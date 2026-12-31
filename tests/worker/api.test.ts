import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { app, ask, blog, empty, leave, migrate, read } from "./setup.ts";

beforeAll(migrate);

beforeEach(empty);

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

/** A database where every statement fails with a message that nobody outside may read. */
const BROKEN = {
	prepare: () => {
		throw new Error("SECRET no such table: spectrum");
	},
	batch: () => Promise.reject(new Error("SECRET batch")),
} as unknown as D1Database;

const post = (body: BodyInit, type = "application/json"): RequestInit => ({
	method: "POST",
	headers: { "content-type": type },
	body,
});

describe("the contract", () => {
	it("API-01 is published as OpenAPI 3.1 and lists every endpoint", async () => {
		const document = await read<{ openapi: string; paths: Record<string, object> }>(
			ask(app(), "/api/openapi.json"),
		);
		expect(document.openapi).toMatch(/^3\.1\./u);
		expect(
			Object.entries(document.paths).flatMap(([path, methods]) =>
				Object.keys(methods).map((method) => `${method} ${path}`),
			),
		).toStrictEqual([
			"get /api/spectrum",
			"put /api/spectrum/mine",
			"get /api/writing",
			"get /api/history",
			"get /api/health",
			"post /api/visits",
			"post /api/vitals",
		]);
	});

	it.each(["/api/nothing", "/api/", "/api/spectrum/yours"])(
		"API-05 answers %s with 404 as JSON",
		async (path) => {
			const response = await ask(app(), path);
			expect(response.status).toBe(404);
			expect(response.headers.get("content-type")).toContain("application/problem+json");
			await expect(response.json()).resolves.toMatchObject({ status: 404 });
		},
	);

	it("API-05 answers a wrong method with an error as JSON", async () => {
		const response = await ask(app(), "/api/spectrum", { method: "DELETE" });
		expect(response.status).toBe(404);
	});
});

describe("bad requests", () => {
	const LCP = { name: "LCP", value: 1, rating: "good" };
	it.each([
		["text that is not JSON", post("{nm:", "application/json")],
		["an empty body", post("")],
		["another kind of content", post("name=LCP", "application/x-www-form-urlencoded")],
		["a missing field", post(JSON.stringify({ page: "/", vitals: [{ name: "LCP" }] }))],
		["a page that does not exist", post(JSON.stringify({ page: "/?id=7", vitals: [LCP] }))],
		[
			"a value that is too large",
			post(JSON.stringify({ page: "/", vitals: [{ ...LCP, value: 600_001 }] })),
		],
		["a visit without numbers", post(JSON.stringify({ page: "/", vitals: [] }))],
		[
			"more numbers than there are",
			post(JSON.stringify({ page: "/", vitals: Array.from({ length: 6 }, () => LCP) })),
		],
	])("API-06 refuses %s with 4xx", async (_case, init) => {
		const target = app();
		const response = await ask(target, "/api/visits", init);
		expect(response.status).toBeGreaterThanOrEqual(400);
		expect(response.status).toBeLessThan(500);
		expect((await ask(target, "/api/health")).status).toBe(200);
	});

	it("API-06 refuses a body of more than 4 KB with 4xx", async () => {
		const target = app();
		const body = JSON.stringify({
			page: "/",
			vitals: [LCP],
			pad: "x".repeat(5000),
		});
		const response = await ask(target, "/api/visits", post(body));
		expect(response.status).toBeGreaterThanOrEqual(400);
		expect(response.status).toBeLessThan(500);
		expect((await ask(target, "/api/health")).status).toBe(200);
	});
});

describe("what the contract does not mention", () => {
	it.each([
		["/api/spectrum/mine", { ...post('{"nm":500,"name":"me"}'), method: "PUT" }],
		[
			"/api/visits",
			post('{"page":"/","vitals":[{"name":"CLS","value":0,"rating":"good"}],"who":"me"}'),
		],
	])("API-02 is refused by %s", async (path, init) => {
		expect((await ask(app(), path, init)).status).toBe(400);
	});
});

describe("when the database is down", () => {
	it.each([
		["reading", "/api/spectrum", undefined],
		["the health check", "/api/health", undefined],
		["leaving light", "/api/spectrum/mine", { ...post('{"nm":500}'), method: "PUT" }],
	])("API-04 API-07 %s gives 503 and no details", async (_case, path, init) => {
		vi.spyOn(console, "log").mockReturnValue();
		vi.spyOn(console, "error").mockReturnValue();
		const response = await ask(app({ DB: BROKEN }), path, init);
		expect(response.status).toBe(503);
		const text = await response.text();
		expect(JSON.parse(text)).toStrictEqual({
			type: "about:blank",
			title: "Temporarily unavailable",
			status: 503,
		});
		expect(text).not.toContain("SECRET");
	});

	it("API-04 writes the reason to the log", async () => {
		const lines: string[] = [];
		vi.spyOn(console, "log").mockImplementation((line: string) => void lines.push(line));
		await ask(app({ DB: BROKEN }), "/api/spectrum");
		expect(lines.join("\n")).toContain("A dependency failed");
		for (const line of lines) {
			expect(JSON.parse(line)).toBeTypeOf("object");
		}
	});
});

describe("health and speed", () => {
	it("API-07 says ok when the database answers", async () => {
		const response = await ask(app(), "/api/health");
		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toStrictEqual({ status: "ok" });
	});

	it("API-08 logs a measurement as JSON, without the visitor", async () => {
		const lines: string[] = [];
		vi.spyOn(console, "log").mockImplementation((line: string) => void lines.push(line));
		const visit = {
			page: "/zh",
			vitals: [
				{ name: "INP", value: 48.5, rating: "good" },
				{ name: "CLS", value: 0, rating: "good" },
			],
		};
		const response = await ask(app(), "/api/visits", post(JSON.stringify(visit)), "203.0.113.5");
		expect(response.status).toBe(204);
		await expect(response.text()).resolves.toBe("");
		const log = lines.join("\n");
		expect(lines).toHaveLength(1);
		expect((JSON.parse(log) as { message: unknown }).message).toStrictEqual(["visit", visit]);
		expect(log).not.toContain("203.0.113.5");
	});

	it("API-08 still takes one number at a time from a page of before", async () => {
		const lines: string[] = [];
		vi.spyOn(console, "log").mockImplementation((line: string) => void lines.push(line));
		const vital = { name: "INP", value: 48.5, rating: "good", page: "/zh" };
		const response = await ask(app(), "/api/vitals", post(JSON.stringify(vital)));
		expect(response.status).toBe(204);
		expect(lines).toHaveLength(1);
		expect((JSON.parse(lines[0]!) as { message: unknown }).message).toStrictEqual(["vital", vital]);
	});
});

describe("writing", () => {
	const FEED = `<rss><channel><item><title>One</title><link>https://blog.markos.cat/one</link><pubDate>01 Dec 2026 00:00:00 GMT</pubDate></item></channel></rss>`;
	const ONE = {
		posts: [{ title: "One", href: "https://blog.markos.cat/one", date: "2026-12-01" }],
	};

	it("WRITE-01 gives the posts, and lets browsers keep them", async () => {
		const response = await ask(app({ blog: blog(() => new Response(FEED)) }), "/api/writing");
		await expect(response.json()).resolves.toStrictEqual(ONE);
		expect(response.headers.get("cache-control")).toContain("max-age=300");
	});

	it("WRITE-04 asks the blog once in five minutes", async () => {
		const asked = vi.fn(() => new Response(FEED));
		const target = app({ blog: blog(asked) });
		vi.useFakeTimers({ now: 0, toFake: ["Date"] });
		await ask(target, "/api/writing");
		vi.setSystemTime(299_999);
		await ask(target, "/api/writing");
		expect(asked).toHaveBeenCalledOnce();
		vi.setSystemTime(300_000);
		await ask(target, "/api/writing");
		expect(asked).toHaveBeenCalledTimes(2);
	});

	it("WRITE-03 tries again when the blog stumbles", async () => {
		const asked = vi
			.fn(() => new Response(FEED))
			.mockReturnValueOnce(new Response("", { status: 503 }));
		const response = await ask(app({ blog: blog(asked) }), "/api/writing");
		expect(response.status).toBe(200);
		expect(asked).toHaveBeenCalledTimes(2);
	});

	it("WRITE-03 gives up on a blog that keeps failing, and then leaves it alone for a while", async () => {
		vi.spyOn(console, "log").mockReturnValue();
		const asked = vi.fn(() => new Response("oops", { status: 500 }));
		const target = app({ blog: blog(asked) });
		vi.useFakeTimers({ now: 1000, toFake: ["Date"] });
		const response = await ask(target, "/api/writing");
		expect(response.status).toBe(503);
		expect(response.headers.get("cache-control")).toBeNull();
		const calls = asked.mock.calls.length;
		expect(calls).toBeLessThanOrEqual(3);
		await ask(target, "/api/writing");
		expect(asked).toHaveBeenCalledTimes(calls);
		vi.setSystemTime(31_000);
		await ask(target, "/api/writing");
		expect(asked.mock.calls.length).toBeGreaterThan(calls);
	});

	it("WRITE-03 waits three seconds at most", async () => {
		vi.spyOn(console, "log").mockReturnValue();
		const silent = blog(() => Promise.withResolvers<Response>().promise);
		const started = performance.now();
		const response = await ask(app({ blog: silent }), "/api/writing");
		expect(response.status).toBe(503);
		expect(performance.now() - started).toBeLessThan(4500);
	});

	it("WRITE-05 takes a blog without a feed as a blog without posts", async () => {
		const asked = vi.fn(() => new Response("", { status: 404 }));
		const target = app({ blog: blog(asked) });
		const response = await ask(target, "/api/writing");
		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toStrictEqual({ posts: [] });
		await ask(target, "/api/writing");
		expect(asked).toHaveBeenCalledTimes(1);
	});

	it("WRITE-03 shows the last good answer while the blog is away", async () => {
		vi.spyOn(console, "log").mockReturnValue();
		let isUp = true;
		const target = app({
			blog: blog(() => (isUp ? new Response(FEED) : new Response("", { status: 404 }))),
		});
		vi.useFakeTimers({ now: 0, toFake: ["Date"] });
		await ask(target, "/api/writing");
		isUp = false;
		vi.setSystemTime(400_000);
		await expect((await ask(target, "/api/writing")).json()).resolves.toStrictEqual(ONE);
	});

	it("WRITE-02 treats a page that is not a feed as a failure", async () => {
		vi.spyOn(console, "log").mockReturnValue();
		const target = app({ blog: blog(() => new Response("<html></html>")) });
		expect((await ask(target, "/api/writing")).status).toBe(503);
	});
});

describe("one bad part", () => {
	it("does not take the others with it", async () => {
		vi.spyOn(console, "log").mockReturnValue();
		const target = app({ DB: BROKEN, blog: blog(() => new Response("<rss><channel/></rss>")) });
		expect((await ask(target, "/api/spectrum")).status).toBe(503);
		expect((await ask(target, "/api/openapi.json")).status).toBe(200);
		expect((await leave(app({ DB: env.DB }), 500)).status).toBe(200);
	});
});
