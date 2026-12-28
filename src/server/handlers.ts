import { Effect, Layer } from "effect";
import { HttpEffect, HttpServerRequest, HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { Api, TooManyRequests, Unavailable } from "./contract.ts";
import { History } from "./history.ts";
import { Limiter } from "./limiter.ts";
import { SpectrumStore } from "./spectrum-store.ts";
import { Writing } from "./writing.ts";

const address = Effect.map(
	HttpServerRequest.HttpServerRequest,
	(request) => request.headers["cf-connecting-ip"] ?? "unknown",
);

const cacheFor = (value: string) =>
	HttpEffect.appendPreResponseHandler((_request, response) =>
		Effect.succeed(HttpServerResponse.setHeader(response, "cache-control", value)),
	);

/** Says what failed in the log, and nothing about it to the visitor. */
const orUnavailable = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
	effect.pipe(
		Effect.tapError((error) => Effect.logError("A dependency failed", error)),
		Effect.mapError(() => new Unavailable({})),
	);

const limitedBy = (limiter: Limiter["Service"]) =>
	Effect.fnUntraced(function* (purpose: string) {
		const from = yield* address;
		if (!(yield* limiter.allows(`${purpose}:${from}`))) {
			return yield* new TooManyRequests({});
		}
		return from;
	});

const spectrum = HttpApiBuilder.group(
	Api,
	"spectrum",
	Effect.fn(function* (handlers) {
		const store = yield* SpectrumStore;
		const limited = limitedBy(yield* Limiter);
		return handlers.handleAll({
			read: () => orUnavailable(store.read),
			leave: ({ payload }) =>
				Effect.flatMap(limited("leave"), (from) => orUnavailable(store.leave(from, payload.nm))),
		});
	}),
);

const writing = HttpApiBuilder.group(
	Api,
	"writing",
	Effect.fn(function* (handlers) {
		const { latest } = yield* Writing;
		return handlers.handleAll({
			latest: () =>
				latest.pipe(
					Effect.tap(() => cacheFor("public, max-age=300, stale-while-revalidate=86400")),
					Effect.map((posts) => ({ posts })),
					Effect.mapError(() => new Unavailable({})),
				),
		});
	}),
);

const history = HttpApiBuilder.group(
	Api,
	"history",
	Effect.fn(function* (handlers) {
		const { read } = yield* History;
		return handlers.handleAll({
			read: () => Effect.tap(read, () => cacheFor("public, max-age=60")),
		});
	}),
);

const system = HttpApiBuilder.group(
	Api,
	"system",
	Effect.fn(function* (handlers) {
		const store = yield* SpectrumStore;
		const limited = limitedBy(yield* Limiter);
		return handlers.handleAll({
			health: () => orUnavailable(Effect.as(store.check, { status: "ok" as const })),
			visit: ({ payload }) =>
				limited("visits").pipe(Effect.andThen(Effect.logInfo("visit", payload))),
			vitals: ({ payload }) =>
				limited("vitals").pipe(Effect.andThen(Effect.logInfo("vital", payload))),
		});
	}),
);

export const HandlersLive = Layer.mergeAll(spectrum, writing, history, system);
