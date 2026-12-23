import { D1Client } from "@effect/sql-d1";
import { Clock, Context, Effect, Layer, Ref, Schedule, Schema } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";

import type { Contributions } from "#/domain/contributions.ts";
import snapshot from "#data/contributions.json" with { type: "json" };

import { History as Shape } from "./contract.ts";
import { Calendars, calendarsOf, join, Years, YEARS } from "./github.ts";

const LOGIN = "MarkChu-git";
const FRESH_MS = 60_000;

export class HistoryError extends Schema.TaggedError<HistoryError>()("HistoryError", {
	reason: Schema.String,
}) {}

interface Kept {
	readonly history: Contributions;
	readonly until: number;
}

/**
 * Every day on GitHub, from the first one on.
 *
 * GitHub is asked on a schedule and the answer is kept in the database, so no visitor ever waits
 * for GitHub, and what is shown is at most a few minutes old. An answer that does not add up
 * changes nothing. Until the first good one, and when the database is away, there is the copy in
 * this repository.
 */
export class History extends Context.Service<
	History,
	{
		readonly read: Effect.Effect<Contributions>;
		/** Asks GitHub. Without a token this does nothing. */
		readonly renew: Effect.Effect<void, HistoryError>;
	}
>()("mysite/History") {
	static readonly layer = (token: string | undefined) =>
		Layer.effect(
			History,
			Effect.gen(function* () {
				const sql = yield* D1Client.D1Client;
				const client = (yield* HttpClient.HttpClient).pipe(
					HttpClient.retryTransient({ schedule: Schedule.exponential("500 millis"), times: 2 }),
				);
				const kept = yield* Ref.make<Kept>({ history: snapshot, until: 0 });

				const read = Effect.gen(function* () {
					const now = yield* Clock.currentTimeMillis;
					const { history, until } = yield* Ref.get(kept);
					if (now < until) {
						return history;
					}
					const [row] = yield* sql<{ readonly data: string }>`SELECT data FROM history`;
					const fresh = row
						? yield* Schema.decodeUnknownEffect(Schema.fromJsonString(Shape))(row.data)
						: history;
					yield* Ref.set(kept, { history: fresh, until: now + FRESH_MS });
					return fresh;
				}).pipe(
					Effect.timeout("1 second"),
					Effect.catch((error) =>
						Effect.logError("The history could not be read", error).pipe(
							Effect.andThen(Ref.get(kept)),
							Effect.map(({ history }) => history),
						),
					),
					Effect.withSpan("History.read"),
				);

				const ask = Effect.fnUntraced(function* (query: string) {
					return yield* client.execute(
						HttpClientRequest.post("https://api.github.com/graphql").pipe(
							HttpClientRequest.bearerToken(token ?? ""),
							HttpClientRequest.setHeader("user-agent", "homepage"),
							HttpClientRequest.bodyJsonUnsafe({ query, variables: { login: LOGIN } }),
						),
					);
				});

				const renew = Effect.gen(function* () {
					const now = new Date(yield* Clock.currentTimeMillis).toISOString();
					const { data } = yield* ask(YEARS).pipe(
						Effect.flatMap(HttpClientResponse.filterStatusOk),
						Effect.flatMap(HttpClientResponse.schemaBodyJson(Years)),
					);
					const years = data.user.contributionsCollection.contributionYears;
					const calendars = yield* ask(calendarsOf(years, now)).pipe(
						Effect.flatMap(HttpClientResponse.filterStatusOk),
						Effect.flatMap(HttpClientResponse.schemaBodyJson(Calendars)),
					);
					const history = yield* Effect.try({
						try: () => join(calendars),
						catch: (error) => new HistoryError({ reason: String(error) }),
					});
					yield* sql`INSERT INTO history (id, data) VALUES (1, ${JSON.stringify(history)}) ON CONFLICT (id) DO UPDATE SET data = excluded.data`;
				}).pipe(
					Effect.timeout("20 seconds"),
					Effect.mapError((error) =>
						error._tag === "HistoryError" ? error : new HistoryError({ reason: error._tag }),
					),
					Effect.withSpan("History.renew"),
				);

				return History.of({ read, renew: token === undefined ? Effect.void : renew });
			}),
		);
}
