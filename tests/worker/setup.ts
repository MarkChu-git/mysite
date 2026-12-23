import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { Effect, Layer } from "effect";
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "effect/http";

import { makeApp, type App } from "#/server/app.ts";

export const migrate = () => applyD1Migrations(env.DB, env.MIGRATIONS);

export const empty = () =>
	env.DB.batch(
		["spectrum", "visit", "salt", "history"].map((table) => env.DB.prepare(`DELETE FROM ${table}`)),
	);

export const rows = async <T>(sql: string): Promise<readonly T[]> =>
	(await env.DB.prepare(sql).all<T>()).results;

/** The world outside, answering however a test wants it to. */
export const blog = (
	answer: (
		url: string,
		request: HttpClientRequest.HttpClientRequest,
	) => Promise<Response> | Response,
) =>
	Layer.succeed(
		HttpClient.HttpClient,
		HttpClient.make((request) =>
			Effect.map(
				Effect.promise(() => Promise.resolve(answer(request.url, request))),
				(response) => HttpClientResponse.fromWeb(request, response),
			),
		),
	);

export const limiter = (allows: (key: string) => boolean | Promise<boolean>): RateLimit => ({
	limit: async ({ key }) => ({ success: await allows(key) }),
});

export const app = (
	options: {
		readonly DB?: D1Database;
		readonly LIMITER?: RateLimit;
		readonly GITHUB_TOKEN?: string;
		readonly blog?: ReturnType<typeof blog>;
	} = {},
): App =>
	makeApp(
		{
			DB: options.DB ?? env.DB,
			LIMITER: options.LIMITER ?? limiter(() => true),
			...(options.GITHUB_TOKEN !== undefined && { GITHUB_TOKEN: options.GITHUB_TOKEN }),
		},
		options.blog ?? blog(() => new Response("", { status: 404 })),
	);

export const ask = (target: App, path: string, init?: RequestInit, from = "192.0.2.1") => {
	const headers = new Headers(init?.headers);
	headers.set("cf-connecting-ip", from);
	return target.fetch(new Request(`https://site.test${path}`, { ...init, headers }));
};

export const leave = (target: App, nm: unknown, from?: string) =>
	ask(
		target,
		"/api/spectrum/mine",
		{
			method: "PUT",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ nm }),
		},
		from,
	);

/** What a response says, for tests that go on to check its shape. */
export const read = async <T>(response: Response | Promise<Response>): Promise<T> =>
	(await response).json<T>();
