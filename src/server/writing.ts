import { Clock, Context, Effect, Layer, Ref, Schedule, Schema } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";

import type { Post } from "./contract.ts";
import { parseFeed } from "./feed.ts";

const FEED = "https://me.markchu.work/rss.xml";
const FRESH_MS = 5 * 60_000;
/** After a failure, how long to leave the blog alone. */
const REST_MS = 30_000;

export class WritingError extends Schema.TaggedError<WritingError>()("WritingError", {
	reason: Schema.String,
}) {}

interface Kept {
	readonly posts: readonly Post[] | undefined;
	readonly until: number;
}

/**
 * The blog's latest posts.
 *
 * Kept in memory for five minutes. When the blog fails, or has nothing, the last posts that it had
 * are used if there are any. Each request that finds nothing kept asks the blog itself: Workers
 * must not wait for another request's work.
 */
export class Writing extends Context.Service<
	Writing,
	{ readonly latest: Effect.Effect<readonly Post[], WritingError> }
>()("mysite/Writing") {
	static readonly layer = Layer.effect(
		Writing,
		Effect.gen(function* () {
			const client = (yield* HttpClient.HttpClient).pipe(
				HttpClient.retryTransient({ schedule: Schedule.exponential("100 millis"), times: 2 }),
			);
			const kept = yield* Ref.make<Kept>({ posts: undefined, until: 0 });

			const ask = client.get(FEED).pipe(
				Effect.flatMap((response) =>
					// A blog without a feed is a blog without posts to show.
					response.status === 404
						? Effect.succeed([])
						: HttpClientResponse.filterStatusOk(response).pipe(
								Effect.flatMap(({ text }) => text),
								Effect.map(parseFeed),
							),
				),
				Effect.timeout("3 seconds"),
				Effect.mapError((error) => new WritingError({ reason: error._tag })),
				Effect.flatMap((posts) =>
					posts ? Effect.succeed(posts) : new WritingError({ reason: "NotAFeed" }),
				),
			);

			const latest = Effect.gen(function* () {
				const now = yield* Clock.currentTimeMillis;
				const { posts, until } = yield* Ref.get(kept);
				if (now < until) {
					return yield* posts ? Effect.succeed(posts) : new WritingError({ reason: "Resting" });
				}
				return yield* ask.pipe(
					Effect.map((fresh) => (fresh.length === 0 && posts ? posts : fresh)),
					Effect.tap((fresh) => Ref.set(kept, { posts: fresh, until: now + FRESH_MS })),
					Effect.tapError((error) => Effect.logWarning("The blog did not answer", error)),
					Effect.catch((error) =>
						Ref.set(kept, { posts, until: now + REST_MS }).pipe(
							Effect.andThen(posts ? Effect.succeed(posts) : Effect.fail(error)),
						),
					),
				);
			}).pipe(Effect.withSpan("Writing.latest"));

			return Writing.of({ latest });
		}),
	);
}
