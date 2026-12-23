import { D1Client } from "@effect/sql-d1";
import { Clock, Context, Effect, Layer } from "effect";
import type { SqlError } from "effect/sql/SqlError";

import type { Spectrum } from "./contract.ts";

const DAY_MS = 86_400_000;

const isoDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

const today = Effect.map(Clock.currentTimeMillis, isoDay);

const toHex = (bytes: ArrayBuffer): string =>
	[...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");

/** An address becomes a name that holds for one day and cannot be turned back once the salt is gone. */
const visitorName = (salt: string, address: string): Effect.Effect<string> =>
	Effect.map(
		Effect.promise(() =>
			crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}:${address}`)),
		),
		toHex,
	);

interface Row {
	readonly nm: number;
	readonly count: number;
}

const toSpectrum = (counts: readonly Row[]): Spectrum => ({
	total: counts.reduce((sum, { count }) => sum + count, 0),
	counts,
});

/**
 * One wavelength per visitor per day, and a count of each wavelength for good.
 *
 * Every write is one atomic batch, so the counts always equal the visits.
 * `formal/proofs/visits.dfy` proves the protocol, `formal/Visits.tla` walks it, and
 * `tests/model/spectrum.system.ts` drives this code against it.
 */
export class SpectrumStore extends Context.Service<
	SpectrumStore,
	{
		readonly read: Effect.Effect<Spectrum, SqlError>;
		readonly leave: (address: string, nm: number) => Effect.Effect<Spectrum, SqlError>;
		/** Forgets visitors and salts from before yesterday. */
		readonly forget: Effect.Effect<void, SqlError>;
		readonly check: Effect.Effect<void, SqlError>;
	}
>()("mysite/SpectrumStore") {
	static readonly layer = Layer.effect(
		SpectrumStore,
		Effect.gen(function* () {
			const sql = yield* D1Client.D1Client;
			const counts = sql<Row>`SELECT nm, count FROM spectrum WHERE count > 0 ORDER BY nm`;

			const saltFor = Effect.fnUntraced(function* (day: string) {
				// Two first visitors at once both offer a salt; the first one stored is used by both.
				const [, rows] = yield* sql.batch([
					sql`INSERT INTO salt (day, value) VALUES (${day}, ${crypto.randomUUID()}) ON CONFLICT DO NOTHING`,
					sql<{ readonly value: string }>`SELECT value FROM salt WHERE day = ${day}`,
				] as const);
				return rows[0]?.value ?? (yield* Effect.die(new Error("The salt was not stored")));
			});

			const leave = Effect.fn("SpectrumStore.leave")(function* (address: string, nm: number) {
				const day = yield* today;
				const visitor = yield* visitorName(yield* saltFor(day), address);
				const results = yield* sql.batch([
					sql`UPDATE spectrum SET count = count - 1 WHERE nm = (SELECT nm FROM visit WHERE visitor = ${visitor})`,
					sql`INSERT INTO spectrum (nm, count) VALUES (${nm}, 1) ON CONFLICT (nm) DO UPDATE SET count = count + 1`,
					sql`INSERT INTO visit (visitor, day, nm) VALUES (${visitor}, ${day}, ${nm}) ON CONFLICT (visitor) DO UPDATE SET nm = excluded.nm`,
					counts,
				] as const);
				return toSpectrum(results[3]);
			});

			const forget = Effect.gen(function* () {
				const yesterday = isoDay((yield* Clock.currentTimeMillis) - DAY_MS);
				yield* sql.batch([
					sql`DELETE FROM visit WHERE day < ${yesterday}`,
					sql`DELETE FROM salt WHERE day < ${yesterday}`,
				] as const);
			}).pipe(Effect.withSpan("SpectrumStore.forget"));

			return SpectrumStore.of({
				read: Effect.map(counts, toSpectrum).pipe(Effect.withSpan("SpectrumStore.read")),
				leave,
				forget,
				check: Effect.asVoid(sql`SELECT count FROM spectrum LIMIT 1`),
			});
		}),
	);
}
