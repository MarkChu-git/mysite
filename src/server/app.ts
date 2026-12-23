import { D1Client } from "@effect/sql-d1";
import { ByteSize, Effect, Layer, Logger, ManagedRuntime } from "effect";
import {
	FetchHttpClient,
	type HttpClient,
	HttpRouter,
	HttpServer,
	HttpServerRequest,
	HttpServerResponse,
} from "effect/http";
import { HttpApiBuilder, HttpApiMiddleware } from "effect/http-api";

import type { Contributions } from "#/domain/contributions.ts";

import { Api } from "./contract.ts";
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
	/** What has to happen every few minutes: forget old visitors, and ask GitHub what is new. */
	readonly tend: () => Promise<void>;
}

/** Everything behind `/api`. Tests pass their own bindings and their own way out to the network. */
export const makeApp = (
	bindings: Bindings,
	http: Layer.Layer<HttpClient.HttpClient> = FetchHttpClient.layer,
): App => {
	const services = Layer.mergeAll(
		SpectrumStore.layer,
		History.layer(bindings.GITHUB_TOKEN).pipe(Layer.provide(http)),
	).pipe(Layer.provide(database(bindings)), Layer.provideMerge(Logs));
	const runtime = ManagedRuntime.make(services);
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
