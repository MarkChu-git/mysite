import { D1Client } from "@effect/sql-d1";
import { ByteSize, Effect, Layer, Logger } from "effect";
import {
	FetchHttpClient,
	type HttpClient,
	HttpRouter,
	HttpServer,
	HttpServerRequest,
	HttpServerResponse,
} from "effect/http";
import { HttpApiBuilder, HttpApiMiddleware } from "effect/http-api";

import { Api } from "./contract.ts";
import { HandlersLive } from "./handlers.ts";
import { Limiter } from "./limiter.ts";
import { SpectrumStore } from "./spectrum-store.ts";
import { Writing } from "./writing.ts";

export interface Bindings {
	readonly DB: D1Database;
	readonly LIMITER: RateLimit;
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

const Store = (bindings: Bindings) =>
	// oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment -- the runtime makes it
	SpectrumStore.layer.pipe(Layer.provide(D1Client.layer({ db: bindings.DB })), Layer.orDie);

export interface App {
	readonly fetch: (request: Request) => Promise<Response>;
	/** The daily clean-up. */
	readonly forget: () => Promise<void>;
}

/** Everything behind `/api`. Tests pass their own bindings and their own way out to the network. */
export const makeApp = (
	bindings: Bindings,
	http: Layer.Layer<HttpClient.HttpClient> = FetchHttpClient.layer,
): App => {
	const { handler } = HttpRouter.toWebHandler(
		Routes.pipe(
			Layer.provide([
				Store(bindings),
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
		forget: () =>
			SpectrumStore.pipe(
				Effect.flatMap((store) => store.forget),
				Effect.provide([Store(bindings), Logs]),
				Effect.runPromise,
			),
	};
};
