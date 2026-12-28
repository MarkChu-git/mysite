import { D1Client } from "@effect/sql-d1";
import { ByteSize, Clock, Effect, Layer, Logger, ManagedRuntime, Random } from "effect";
import {
	FetchHttpClient,
	type HttpClient,
	HttpRouter,
	HttpServer,
	HttpServerRequest,
	HttpServerResponse,
} from "effect/http";
import { HttpApiBuilder, HttpApiMiddleware } from "effect/http-api";

import { colourOf, drawLight, type Colour } from "#/domain/colours.ts";
import type { Edits } from "#/domain/content.ts";
import type { Contributions } from "#/domain/contributions.ts";

import { Published } from "./content.ts";
import { Api, type Spectrum } from "./contract.ts";
import { HandlersLive } from "./handlers.ts";
import { History } from "./history.ts";
import { Limiter } from "./limiter.ts";
import { SpectrumStore } from "./spectrum-store.ts";
import { Writing } from "./writing.ts";

export interface Bindings {
	readonly DB: D1Database;
	readonly LIMITER: RateLimit;
	/** Lets the site read the owner's days on GitHub. Without it the page shows the last known ones. */
	readonly GITHUB_TOKEN?: string;
}

const MAX_BODY = ByteSize.kibibytes(4);

const NotFound = HttpRouter.add(
	"*",
	"/api/*",
	HttpServerResponse.jsonUnsafe(
		{ type: "about:blank", title: "Not Found", status: 404 },
		{ status: 404, contentType: "application/problem+json" },
	),
);

const Routes = Layer.mergeAll(
	HttpApiBuilder.layer(Api, { openapiPath: "/api/openapi.json" }).pipe(Layer.provide(HandlersLive)),
	NotFound,
).pipe(
	Layer.provide(HttpApiMiddleware.layerProblemDetails({ includeDetails: true })),
	Layer.provide(Layer.succeed(HttpServerRequest.MaxBodySize, MAX_BODY)),
);

const Logs = Logger.layer([Logger.consoleJson]);

const database = (bindings: Bindings) =>
	// oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment -- the runtime makes it
	Layer.orDie(D1Client.layer({ db: bindings.DB }));

export interface App {
	readonly fetch: (request: Request) => Promise<Response>;
	/** What the page shows of the owner's days. Never fails. */
	readonly history: () => Promise<Contributions>;
	/** What the owner changed in the texts of this repository. Never fails. */
	readonly content: () => Promise<Edits>;
	/** Whose light a link to the page is shown in: that of one visitor, drawn by lot. Never fails. */
	readonly light: () => Promise<Colour>;
	/** What has to happen every few minutes: forget old visitors, and ask GitHub what is new. */
	readonly tend: () => Promise<void>;
}

/** Before the first visitor has left a colour, the light is that of a warm lamp. */
const LAMP = 604;

const FRESH_MS = 60_000;

/** Everything behind `/api`. Tests pass their own bindings and their own way out to the network. */
export const makeApp = (
	bindings: Bindings,
	http: Layer.Layer<HttpClient.HttpClient> = FetchHttpClient.layer,
): App => {
	const services = Layer.mergeAll(
		SpectrumStore.layer,
		Published.layer,
		History.layer(bindings.GITHUB_TOKEN).pipe(Layer.provide(http)),
	).pipe(Layer.provide(database(bindings)), Layer.provideMerge(Logs));
	const runtime = ManagedRuntime.make(services);
	let kept: { readonly counts: Spectrum["counts"]; readonly until: number } = {
		counts: [],
		until: 0,
	};
	/**
	 * Every page asks for this, so an answer is kept for a minute. Each request that finds nothing
	 * kept asks the database itself: Workers must not wait for another request's work.
	 */
	const spectrum = Effect.gen(function* () {
		const now = yield* Clock.currentTimeMillis;
		if (now < kept.until) {
			return kept.counts;
		}
		const { counts } = yield* Effect.flatMap(SpectrumStore, ({ read }) => read);
		kept = { counts, until: now + FRESH_MS };
		return counts;
	}).pipe(
		Effect.timeout("1 second"),
		Effect.catch((error) =>
			Effect.logError("The light could not be read", error).pipe(
				Effect.andThen(Effect.sync(() => kept.counts)),
			),
		),
	);
	const { handler } = HttpRouter.toWebHandler(
		Routes.pipe(
			Layer.provide([
				services,
				Writing.layer.pipe(Layer.provide(http)),
				Limiter.fromBinding(bindings.LIMITER),
			]),
			Layer.provide(HttpServer.layerServices),
			Layer.provideMerge(Logs),
		),
		{ disableLogger: true },
	);
	return {
		fetch: (request) => handler(request),
		history: () => runtime.runPromise(Effect.flatMap(History, ({ read }) => read)),
		content: () => runtime.runPromise(Effect.flatMap(Published, ({ read }) => read)),
		light: () =>
			runtime.runPromise(
				Effect.zipWith(spectrum, Random.next, (counts, chance) =>
					colourOf(drawLight(counts, chance) ?? LAMP),
				),
			),
		tend: () =>
			runtime.runPromise(
				Effect.all(
					[
						Effect.flatMap(SpectrumStore, ({ forget }) => forget),
						Effect.flatMap(History, ({ renew }) => renew).pipe(
							Effect.catch((error) => Effect.logError("GitHub did not answer", error)),
						),
					],
					{ concurrency: "unbounded", discard: true },
				),
			),
	};
};
