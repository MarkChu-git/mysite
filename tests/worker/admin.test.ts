import { getMigrations } from "better-auth/db/migration";
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { Health, Traffic, Worker } from "#/domain/admin.ts";
import worker from "#/server.ts";
import { makeAuth, OWNER } from "#/server/admin/auth.ts";
import type { Fetch } from "#/server/admin/cloudflare.ts";
import { admin, type AdminBindings } from "#/server/admin/index.ts";

import { limiter, migrate, rows } from "./setup.ts";

const ORIGIN = "https://markos.cat";
const SECRETS = {
	BETTER_AUTH_SECRET: "a-secret-of-this-test-that-is-long-enough",
	GITHUB_CLIENT_ID: "client",
	GITHUB_CLIENT_SECRET: "hidden",
};
const LIMITER = limiter(() => true);
const READY: AdminBindings = { DB: env.DB, LIMITER, ...SECRETS, ANALYTICS_TOKEN: "statistics" };
const PATHS = ["me", "traffic", "visitor", "health", "search", "nothing"] as const;

beforeAll(migrate);

beforeEach(async () => {
	await env.DB.batch(
		["session", "account", "user", "verification"].map((table) =>
			env.DB.prepare(`DELETE FROM ${table}`),
		),
	);
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const cookiesOf = (response: Response): string =>
	response.headers
		.getSetCookie()
		.map((cookie) => cookie.split(";")[0])
		.join("; ");

const get = (path: string, cookie = "", http?: Fetch) =>
	admin(new Request(`${ORIGIN}${path}`, { headers: { cookie } }), READY, http);

/** Goes through the whole sign-in, with a GitHub that says who it is. */
const signIn = async (id: number, landing = "/admin") => {
	vi.stubGlobal("fetch", (input: RequestInfo | URL): Promise<Response> => {
		const { hostname, pathname } = new URL(input instanceof Request ? input.url : input);
		if (hostname === "github.com") {
			return Promise.resolve(
				Response.json({ access_token: "from-github", token_type: "bearer", scope: "" }),
			);
		}
		return Promise.resolve(
			pathname === "/user/emails"
				? Response.json([{ email: "me@site.test", primary: true, verified: true }])
				: Response.json({ id, login: "someone", name: "Someone", email: "me@site.test" }),
		);
	});
	const start = await admin(
		new Request(`${ORIGIN}/api/auth/sign-in/social`, {
			method: "POST",
			headers: { "content-type": "application/json", origin: ORIGIN },
			body: JSON.stringify({ provider: "github", callbackURL: "/admin" }),
		}),
		READY,
	);
	const { url } = await start.json<{ url: string }>();
	const to = new URL(url);
	expect(to.hostname).toBe("github.com");
	expect(to.searchParams.get("redirect_uri")).toBe(`${ORIGIN}/api/auth/callback/github`);
	const back = await get(
		`/api/auth/callback/github?code=code&state=${to.searchParams.get("state")}`,
		cookiesOf(start),
	);
	expect(back.headers.get("location")).toBe(landing);
	return cookiesOf(back);
};

describe("the gate", () => {
	it.each(PATHS)("ADMIN-01 tells a stranger nothing at %s", async (path) => {
		const http = vi.fn<Fetch>();
		for (const cookie of ["", "__Secure-better-auth.session_token=made-up.signature"]) {
			const response = await get(`/api/admin/${path}?range=day&host=all`, cookie, http);
			expect(response.status).toBe(401);
			expect(response.headers.get("cache-control")).toBe("no-store");
		}
		expect(http).not.toHaveBeenCalled();
	});

	it("ADMIN-01 lets the owner in, and out again", async () => {
		const cookie = await signIn(Number(OWNER));
		expect((await get("/api/admin/me", cookie)).status).toBe(200);
		await admin(
			new Request(`${ORIGIN}/api/auth/sign-out`, {
				method: "POST",
				headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
				body: "{}",
			}),
			READY,
		);
		expect((await get("/api/admin/me", cookie)).status).toBe(401);
	});

	it("ADMIN-01 does not even keep the name of another GitHub user", async () => {
		const cookie = await signIn(7, "/admin?error=not_owner");
		expect((await get("/api/admin/me", cookie)).status).toBe(401);
		await expect(rows("SELECT id FROM user")).resolves.toStrictEqual([]);
		await expect(rows("SELECT id FROM session")).resolves.toStrictEqual([]);
		await expect(rows("SELECT id FROM verification")).resolves.toStrictEqual([]);
	});

	it("ADMIN-01 keeps out a user who got in by another way", async () => {
		const cookie = await signIn(Number(OWNER));
		await env.DB.prepare("UPDATE account SET accountId = '7'").run();
		expect((await get("/api/admin/me", cookie)).status).toBe(401);
	});

	it("ADMIN-01 keeps nothing that opens GitHub", async () => {
		await signIn(Number(OWNER));
		await expect(
			rows("SELECT accessToken, refreshToken, idToken FROM account"),
		).resolves.toStrictEqual([{ accessToken: null, refreshToken: null, idToken: null }]);
	});

	it("ADMIN-01 stays shut until it is set up", async () => {
		for (const path of ["/api/admin/me", "/api/auth/get-session"]) {
			const response = await admin(new Request(`${ORIGIN}${path}`), { DB: env.DB, LIMITER });
			expect(response.status).toBe(503);
		}
	});

	it("has the tables that Better Auth expects", async () => {
		const auth = makeAuth(env.DB, SECRETS, ORIGIN);
		const { toBeCreated, toBeAdded } = await getMigrations(auth.options);
		expect(toBeCreated).toStrictEqual([]);
		expect(toBeAdded).toStrictEqual([]);
	});
});

describe("the page itself", () => {
	it.each(["/admin", "/zh/admin", "/admin/"])("ADMIN-02 hides %s from search", async (path) => {
		const response = await worker.fetch(
			new Request(`${ORIGIN}${path}`) as Parameters<typeof worker.fetch>[0],
			env,
		);
		expect(response.headers.get("x-robots-tag")).toBe("noindex");
		expect(response.headers.get("cache-control")).toBe("no-store");
	});

	it("ADMIN-02 leaves the other pages alone", async () => {
		const response = await worker.fetch(
			new Request(`${ORIGIN}/administer`) as Parameters<typeof worker.fetch>[0],
			env,
		);
		expect(response.headers.has("x-robots-tag")).toBe(false);
	});
});

/** What Cloudflare answers, and what it was asked. */
const cloudflare = (viewer: object, asked: unknown[] = []): Fetch =>
	vi.fn<Fetch>((_input, init) => {
		asked.push(JSON.parse(init?.body as string));
		return Promise.resolve(Response.json({ data: { viewer }, errors: null }));
	});

describe("the statistics", () => {
	const steps = {
		zones: [
			{
				steps: [
					{
						count: 1,
						dimensions: {
							datetime: "2026-12-28T10:00:00Z",
							clientRequestHTTPHost: "markos.cat",
							clientRequestPath: "/zh",
							edgeResponseStatus: 200,
							userAgent: "Safari",
						},
					},
				],
			},
		],
	};

	it("ADMIN-03 follows one address, without the owner's own requests", async () => {
		const cookie = await signIn(Number(OWNER));
		const asked: { variables: { requests: Record<string, unknown> } }[] = [];
		const response = await get(
			"/api/admin/visitor?range=week&host=site&ip=2001:db8::1",
			cookie,
			cloudflare(steps, asked),
		);
		await expect(response.json()).resolves.toStrictEqual([
			{
				at: "2026-12-28T10:00:00Z",
				host: "markos.cat",
				path: "/zh",
				status: 200,
				agent: "Safari",
				count: 1,
			},
		]);
		const { requests } = asked[0]!.variables;
		expect(requests).toMatchObject({
			clientIP: "2001:db8::1",
			clientRequestHTTPHost_in: ["markos.cat"],
		});
		expect(JSON.stringify(requests)).toContain("/admin%");
	});

	it.each([
		"/api/admin/visitor?range=week&host=site&ip=1%22%7D",
		"/api/admin/visitor?range=week&host=site",
		"/api/admin/traffic?range=year&host=all",
		"/api/admin/traffic?range=day&host=toString",
	])("ADMIN-03 refuses %s", async (path) => {
		const http = vi.fn<Fetch>();
		expect((await get(path, await signIn(Number(OWNER)), http)).status).toBe(400);
		expect(http).not.toHaveBeenCalled();
	});

	describe("at ten past one at night", () => {
		beforeEach(() => {
			vi.useFakeTimers({ now: new Date("2026-12-28T01:10:00Z"), toFake: ["Date"] });
		});

		afterEach(() => {
			vi.useRealTimers();
		});

		const share = (count: number, dimensions: object) => ({ count, dimensions });
		const who = (clientIP: string, count: number) => ({
			...share(count, {
				clientIP,
				clientCountryName: "AU",
				clientDeviceType: "mobile",
				userAgentBrowser: "Safari",
				userAgentOS: "iOS",
				verifiedBotCategory: "",
			}),
			sum: { visits: 1 },
		});

		it("ADMIN-03 puts requests, bytes, visitors and views into the same hours", async () => {
			const cookie = await signIn(Number(OWNER));
			const asked: { query: string; variables: { requests: Record<string, unknown> } }[] = [];
			const response = await get(
				"/api/admin/traffic?range=day&host=all",
				cookie,
				cloudflare(
					{
						zones: [
							{
								total: [
									{
										count: 9,
										sum: { visits: 2, edgeResponseBytes: 900 },
										avg: { sampleInterval: 10 },
									},
								],
								times: [
									{
										...share(4, { datetimeHour: "2026-12-27T01:00:00Z" }),
										sum: { edgeResponseBytes: 400 },
									},
									{
										...share(5, { datetimeHour: "2026-12-28T01:00:00Z" }),
										sum: { edgeResponseBytes: 500 },
									},
								],
								who: [who("::1", 7), who("::2", 2)],
								hours: [
									share(3, { clientIP: "::1", datetimeHour: "2026-12-28T01:00:00Z" }),
									share(2, { clientIP: "::2", datetimeHour: "2026-12-28T01:00:00Z" }),
									share(4, { clientIP: "::1", datetimeHour: "2026-12-27T01:00:00Z" }),
								],
							},
						],
						accounts: [
							{
								times: [
									{ ...share(3, { datetimeHour: "2026-12-28T01:00:00Z" }), sum: { visits: 2 } },
								],
								pages: [share(3, { requestHost: "markos.cat", requestPath: "/zh" })],
								referrers: [
									share(2, { refererHost: "markos.cat" }),
									share(1, { refererHost: "github.com" }),
								],
								countries: [share(3, { countryName: "AU" })],
								systems: [share(3, { userAgentOS: "iOS" })],
								browsers: [share(3, { userAgentBrowser: "Safari" })],
							},
						],
					},
					asked,
				),
			);
			const { points, visitors, ...rest } = await response.json<Traffic>();
			const quiet = { requests: 0, bytes: 0, visitors: 0, visits: 0, views: 0 };
			expect(points).toHaveLength(25);
			expect([points[0], points[1], points[24]]).toStrictEqual([
				{ ...quiet, at: "2026-12-27T01:00:00Z", requests: 4, bytes: 400, visitors: 1 },
				{ ...quiet, at: "2026-12-27T02:00:00Z" },
				{ at: "2026-12-28T01:00:00Z", requests: 5, bytes: 500, visitors: 2, visits: 2, views: 3 },
			]);
			expect(visitors.map(({ ip, activity }) => [ip, activity[0], activity[23]])).toStrictEqual([
				["::1", 4, 3],
				["::2", 0, 2],
			]);
			expect(rest).toStrictEqual({
				requests: 9,
				visits: 2,
				views: 3,
				bytes: 900,
				isPartial: true,
				pages: [{ name: "markos.cat/zh", count: 3 }],
				referrers: [{ name: "github.com", count: 1 }],
				countries: [{ name: "AU", count: 3 }],
				systems: [{ name: "iOS", count: 3 }],
				browsers: [{ name: "Safari", count: 3 }],
			});
			expect(asked[0]!.variables.requests).toMatchObject({
				datetime_geq: "2026-12-27T01:11:00.000Z",
				datetime_leq: "2026-12-28T01:10:00.000Z",
			});
		});

		it("ADMIN-13 follows the answers and the runs of each worker by day", async () => {
			const cookie = await signIn(Number(OWNER));
			const asked: { query: string; variables: Record<string, Record<string, unknown>> }[] = [];
			const ran = (requests: number, errors: number) => ({ sum: { requests, errors } });
			const grades = Object.fromEntries(
				["lcp", "inp", "fcp", "ttfb", "cls"].flatMap((metric, index) => [
					[`${metric}Good`, 10 + index],
					[`${metric}NeedsImprovement`, 5],
					[`${metric}Poor`, index],
				]),
			);
			const response = await get(
				"/api/admin/health?range=week&host=all",
				cookie,
				cloudflare(
					{
						zones: [
							{
								flow: [
									share(5, { date: "2026-12-27", edgeResponseStatus: 200 }),
									share(2, { date: "2026-12-27", edgeResponseStatus: 204 }),
									share(1, { date: "2026-12-28", edgeResponseStatus: 530 }),
								],
								broken: [
									share(1, {
										clientRequestHTTPHost: "markos.cat",
										clientRequestPath: "/zh",
										edgeResponseStatus: 530,
									}),
								],
							},
						],
						accounts: [
							{
								speeds: [
									{
										...share(19, { requestHost: "markos.cat" }),
										sum: grades,
										quantiles: {
											largestContentfulPaintP75: 901_000,
											// Nobody pressed anything.
											interactionToNextPaintP75: -1,
											firstContentfulPaintP75: 800_000,
											timeToFirstByteP75: 696_000,
											cumulativeLayoutShiftP75: 0.002,
										},
									},
								],
								mysite: [{ ...ran(12, 4), quantiles: { cpuTimeP50: 21_121 } }],
								mysiteRuns: [
									{ ...ran(10, 4), dimensions: { date: "2026-12-27" } },
									{ ...ran(2, 0), dimensions: { date: "2026-12-28" } },
								],
								// It did not run at all.
								blog: [],
								blogRuns: [],
							},
						],
					},
					asked,
				),
			);
			const { speeds, workers, flow, broken } = await response.json<Health>();
			expect(speeds).toStrictEqual([
				{
					host: "markos.cat",
					samples: 19,
					lcp: 901,
					inp: -0.001,
					fcp: 800,
					ttfb: 696,
					cls: 0.002,
					grades: {
						lcp: [10, 5, 0],
						inp: [11, 5, 1],
						fcp: [12, 5, 2],
						ttfb: [13, 5, 3],
						cls: [14, 5, 4],
					},
				},
			]);
			expect(workers).toHaveLength(1);
			const [{ runs, ...mysite }] = workers as [Worker];
			expect(mysite).toStrictEqual({ name: "mysite", requests: 12, errors: 4, cpu: 21.121 });
			// Seven days of each.
			expect(runs).toHaveLength(14);
			expect(runs.filter(({ count }) => count > 0)).toStrictEqual([
				{ at: "2026-12-27", name: "ok", count: 6 },
				{ at: "2026-12-28", name: "ok", count: 2 },
				{ at: "2026-12-27", name: "failed", count: 4 },
			]);
			expect(flow).toHaveLength(28);
			expect(flow[0]).toStrictEqual({ at: "2026-12-22", name: "2xx", count: 0 });
			expect(flow.filter(({ count }) => count > 0)).toStrictEqual([
				{ at: "2026-12-27", name: "2xx", count: 7 },
				{ at: "2026-12-28", name: "5xx", count: 1 },
			]);
			expect(broken).toStrictEqual([{ host: "markos.cat", path: "/zh", status: 530, count: 1 }]);
			// Cloudflare only says the name of a new worker when it is asked for that one alone.
			const { mysite: one, blog: other } = asked[0]!.variables;
			expect(one).toStrictEqual({
				datetime_geq: "2026-12-22T00:00:00.000Z",
				datetime_leq: "2026-12-28T01:10:00.000Z",
				scriptName: "mysite",
			});
			expect(other).toStrictEqual({ ...one, scriptName: "blog" });
		});

		it("ADMIN-20 counts the robots by day even when only one day is looked at", async () => {
			const cookie = await signIn(Number(OWNER));
			const crawl = (count: number, date: string, verifiedBotCategory: string) =>
				share(count, {
					userAgent: "GPTBot/1.4",
					verifiedBotCategory,
					clientRequestHTTPHost: "markos.cat",
					clientRequestPath: "/",
					date,
				});
			const response = await get(
				"/api/admin/search?range=day&host=all",
				cookie,
				cloudflare({
					zones: [
						{
							crawls: [
								crawl(2, "2026-12-27", "AI Crawler"),
								crawl(1, "2026-12-27", "AI Crawler"),
								crawl(1, "2026-12-28", "Search Engine Crawler"),
							],
						},
					],
					accounts: [
						{
							referrers: [
								share(4, { refererHost: "" }),
								share(2, { refererHost: "bing.com" }),
								share(1, { refererHost: "github.com" }),
							],
						},
					],
				}),
			);
			await expect(response.json()).resolves.toStrictEqual({
				crawls: [
					{ at: "2026-12-27", name: "AI Crawler", count: 3 },
					{ at: "2026-12-28", name: "AI Crawler", count: 0 },
					{ at: "2026-12-27", name: "Search Engine Crawler", count: 0 },
					{ at: "2026-12-28", name: "Search Engine Crawler", count: 1 },
				],
				crawlers: [
					{
						name: "GPTBot",
						kind: "AI Crawler",
						count: 4,
						pages: ["markos.cat/"],
						last: "2026-12-28",
					},
				],
				engines: [{ name: "bing.com", count: 2 }],
			});
		});
	});

	it("ADMIN-03 says so when Cloudflare does not answer, and keeps the reason in the log", async () => {
		const log = vi.spyOn(console, "error").mockReturnValue();
		const cookie = await signIn(Number(OWNER));
		for (const failing of [
			() => Promise.resolve(new Response("", { status: 500 })),
			() => Promise.resolve(Response.json({ data: null, errors: [{ message: "SECRET" }] })),
			() => Promise.reject(new Error("SECRET")),
		]) {
			const response = await get("/api/admin/health?range=day&host=all", cookie, failing);
			expect(response.status).toBe(502);
			await expect(response.text()).resolves.not.toContain("SECRET");
		}
		expect(log).toHaveBeenCalledTimes(3);
	});
});
