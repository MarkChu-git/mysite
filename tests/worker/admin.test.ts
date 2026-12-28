import { getMigrations } from "better-auth/db/migration";
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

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
