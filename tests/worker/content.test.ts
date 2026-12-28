import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { merge, problemsIn } from "#/domain/content-rules.ts";
import type { Desk, Edits } from "#/domain/content.ts";
import { mayFollow } from "#/domain/revisions.ts";
import worker from "#/server.ts";
import { OWNER } from "#/server/admin/auth.ts";
import { append } from "#/server/admin/content.ts";
import { admin, type AdminBindings } from "#/server/admin/index.ts";
import { BASE } from "#/server/content.ts";

import { app, migrate, rows } from "./setup.ts";

const ORIGIN = "http://localhost:5200";
const READY: AdminBindings = {
	DB: env.DB,
	LIMITER: { limit: () => Promise.resolve({ success: true }) },
	BETTER_AUTH_SECRET: "a-secret-of-this-test-that-is-long-enough",
	GITHUB_CLIENT_ID: "client",
	GITHUB_CLIENT_SECRET: "hidden",
};
const PATH = "/api/admin/content";
const RESTORE = `${PATH}/restore`;
const HELLO: Edits = { texts: { en: { contact_title: "Write to me" } } };
const COLOUR: Edits = { texts: { zh: { light_title: "挑个颜色" } } };

beforeAll(migrate);

beforeEach(async () => {
	await env.DB.batch(
		["content", "session", "account", "user"].map((table) =>
			env.DB.prepare(`DELETE FROM ${table}`),
		),
	);
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const cookiesOf = (response: Response): string =>
	response.headers
		.getSetCookie()
		.map((cookie) => cookie.split(";")[0])
		.join("; ");

/** Comes in as the owner, with a GitHub that says so. */
const signIn = async (): Promise<string> => {
	vi.stubGlobal("fetch", (input: RequestInfo | URL) => {
		const { hostname, pathname } = new URL(input instanceof Request ? input.url : input);
		if (hostname === "github.com") {
			return Promise.resolve(Response.json({ access_token: "token", token_type: "bearer" }));
		}
		return Promise.resolve(
			pathname === "/user/emails"
				? Response.json([{ email: "me@site.test", primary: true, verified: true }])
				: Response.json({ id: Number(OWNER), login: "me", name: "Me", email: "me@site.test" }),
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
	const back = await admin(
		new Request(
			`${ORIGIN}/api/auth/callback/github?code=code&state=${new URL(url).searchParams.get("state")}`,
			{ headers: { cookie: cookiesOf(start) } },
		),
		READY,
	);
	return cookiesOf(back);
};

interface Asking {
	readonly method?: string;
	readonly body?: unknown;
	readonly headers?: Readonly<Record<string, string>>;
	readonly bindings?: AdminBindings;
}

const ask = (cookie: string, path: string, asking: Asking = {}) => {
	const { method = "GET", body, headers = {}, bindings = READY } = asking;
	return admin(
		new Request(`${ORIGIN}${path}`, {
			method,
			headers: { cookie, origin: ORIGIN, "content-type": "application/json", ...headers },
			...(body !== undefined && { body: typeof body === "string" ? body : JSON.stringify(body) }),
		}),
		bindings,
	);
};
const put = (cookie: string, from: number, edits: unknown) =>
	ask(cookie, PATH, { method: "PUT", body: { from, edits } });
const bringBack = (cookie: string, from: number, revision: unknown) =>
	ask(cookie, RESTORE, { method: "POST", body: { from, revision } });
const deskOf = async (response: Response | Promise<Response>): Promise<Desk> => {
	const settled = await response;
	expect(settled.status).toBe(200);
	return settled.json();
};

type Prepare = D1Database["prepare"];

/** The same database behind another object, as another part of the server has it. */
const database = (prepare: Prepare = (sql) => env.DB.prepare(sql)): D1Database =>
	new Proxy(env.DB, {
		get: (target, name) => {
			const value: unknown = name === "prepare" ? prepare : Reflect.get(target, name);
			return typeof value === "function" ? (value.bind(target) as unknown) : value;
		},
	});
const away: Prepare = () => {
	throw new Error("D1 is down: SECRET");
};

describe("ADMIN-32 publishing", () => {
	it("begins with the repository, and keeps every revision", async () => {
		const cookie = await signIn();
		const first = await deskOf(ask(cookie, PATH));
		expect(first).toStrictEqual({
			revision: 0,
			edits: {},
			isShown: true,
			base: BASE,
			history: [],
		});
		const one = await deskOf(put(cookie, 0, HELLO));
		expect(one).toMatchObject({ revision: 1, edits: HELLO, isShown: true });
		const two = await deskOf(put(cookie, 1, COLOUR));
		expect(two).toMatchObject({ revision: 2, edits: COLOUR });
		expect(two.history.map(({ revision, edits }) => [revision, edits])).toStrictEqual([
			[2, COLOUR],
			[1, HELLO],
		]);
		// Only what was changed is in the database.
		await expect(rows("SELECT data FROM content ORDER BY revision")).resolves.toStrictEqual([
			{ data: JSON.stringify(HELLO) },
			{ data: JSON.stringify(COLOUR) },
		]);
	});

	it("brings back an older revision as a new one, and the repository too", async () => {
		const cookie = await signIn();
		await put(cookie, 0, HELLO);
		await put(cookie, 1, COLOUR);
		const third = await deskOf(bringBack(cookie, 2, 1));
		expect(third).toMatchObject({ revision: 3, edits: HELLO });
		expect(third.history[0]).toMatchObject({ revision: 3, restores: 1 });
		const fourth = await deskOf(bringBack(cookie, 3, 0));
		expect(fourth).toMatchObject({ revision: 4, edits: {} });
		expect(fourth.history).toHaveLength(4);
		expect((await bringBack(cookie, 4, 9)).status).toBe(404);
		expect((await bringBack(cookie, 1, 2)).status).toBe(409);
	});

	it("publishes nothing that breaks a rule, and says where", async () => {
		const cookie = await signIn();
		const response = await put(cookie, 0, { texts: { en: { contact_title: "Say it." } } });
		expect(response.status).toBe(422);
		await expect(response.json()).resolves.toMatchObject({
			problems: [{ path: "texts.en.contact_title", reason: "stop" }],
		});
		// Nor an old one that no longer fits.
		await append(env.DB, 0, { links: { blog: "http://old.test" } });
		expect((await bringBack(cookie, 1, 1)).status).toBe(422);
		await expect(rows("SELECT revision FROM content")).resolves.toHaveLength(1);
	});
});

describe("ADMIN-33 two editors at once", () => {
	it("refuses a save that began from an older revision, and changes nothing", async () => {
		const cookie = await signIn();
		await put(cookie, 0, HELLO);
		const late = await put(cookie, 0, COLOUR);
		expect(late.status).toBe(409);
		expect((await put(cookie, 2, COLOUR)).status).toBe(409);
		await expect(deskOf(ask(cookie, PATH))).resolves.toMatchObject({ revision: 1, edits: HELLO });
	});

	it("takes one of many saves that arrive together", async () => {
		const cookie = await signIn();
		for (const from of [0, 1, 2]) {
			const statuses = await Promise.all(
				Array.from({ length: 8 }, async () => (await put(cookie, from, HELLO)).status),
			);
			expect(statuses.toSorted((one, other) => one - other)).toStrictEqual([
				200,
				...Array.from({ length: 7 }, () => 409),
			]);
		}
		await expect(rows("SELECT revision FROM content")).resolves.toHaveLength(3);
	});

	it("the database decides just like the rule that is proved", async () => {
		let latest = 0;
		// Always the same numbers, from the revision before the latest to the one after it.
		let seed = 5;
		for (let turn = 0; turn < 60; turn += 1) {
			seed = (seed * 75 + 74) % 65_537;
			const from = Math.max(0, latest - 1 + (seed % 3));
			const isNext = mayFollow(latest, from);
			await expect(append(env.DB, from, {}), `${from} after ${latest}`).resolves.toBe(isNext);
			latest += isNext ? 1 : 0;
		}
		expect(latest).toBeGreaterThan(10);
		await expect(rows("SELECT max(revision) AS latest FROM content")).resolves.toStrictEqual([
			{ latest },
		]);
	});
});

describe("ADMIN-34 what visitors get", () => {
	it("is the repository's text as long as nothing was changed", async () => {
		await expect(app().content()).resolves.toStrictEqual({});
		// Otherwise nothing could ever be published.
		expect(problemsIn(BASE, BASE)).toStrictEqual([]);
	});

	it("is what was published last, at most a minute later", async () => {
		vi.useFakeTimers({ toFake: ["Date"], now: 1_000_000 });
		const target = app();
		await append(env.DB, 0, HELLO);
		await expect(target.content()).resolves.toStrictEqual(HELLO);
		await append(env.DB, 1, COLOUR);
		vi.setSystemTime(1_059_999);
		await expect(target.content()).resolves.toStrictEqual(HELLO);
		vi.setSystemTime(1_060_000);
		await expect(target.content()).resolves.toStrictEqual(COLOUR);
	});

	it("is handed to every page", async () => {
		await append(env.DB, 0, HELLO);
		const response = await worker.fetch(
			new Request("https://site.test/") as Parameters<typeof worker.fetch>[0],
			{ ...env, DB: database() },
		);
		expect(JSON.parse(response.headers.get("x-content") ?? "null")).toStrictEqual(HELLO);
	});

	it("is the repository's text when the database is away", async () => {
		const log = vi.spyOn(console, "log").mockReturnValue();
		await expect(app({ DB: database(away) }).content()).resolves.toStrictEqual({});
		expect(log.mock.calls.join("\n")).toContain("could not be read");
	});

	it("comes within a second, whatever the database does", async () => {
		vi.spyOn(console, "log").mockReturnValue();
		const { promise: never } = Promise.withResolvers<never>();
		const statement = { bind: () => statement, all: () => never, raw: () => never };
		const DB = database(() => statement as unknown as D1PreparedStatement);
		const start = Date.now();
		await expect(app({ DB }).content()).resolves.toStrictEqual({});
		expect(Date.now() - start).toBeLessThan(1500);
	});

	it("stays what it was when the database goes away later", async () => {
		vi.spyOn(console, "log").mockReturnValue();
		vi.useFakeTimers({ toFake: ["Date"], now: 1_000_000 });
		await append(env.DB, 0, HELLO);
		let isAway = false;
		const DB = database((sql) => (isAway ? away(sql) : env.DB.prepare(sql)));
		const target = app({ DB });
		await expect(target.content()).resolves.toStrictEqual(HELLO);
		isAway = true;
		vi.setSystemTime(2_000_000);
		await expect(target.content()).resolves.toStrictEqual(HELLO);
	});

	it.each([
		["a mark is missing", { texts: { en: { summary: "Only words" } } }],
		["a text no longer exists", { texts: { en: { old_title: "Old" } } }],
		["it is something else", [1, 2]],
	])("is the repository's text when %s", async (_, stored) => {
		const log = vi.spyOn(console, "log").mockReturnValue();
		await append(env.DB, 0, stored as Edits);
		await expect(app().content()).resolves.toStrictEqual({});
		expect(log.mock.calls.join("\n")).toContain("does not fit");
		// The owner is told, and can still save the next revision.
		const cookie = await signIn();
		await expect(deskOf(ask(cookie, PATH))).resolves.toMatchObject({ revision: 1, isShown: false });
		const next = await deskOf(put(cookie, 1, HELLO));
		expect(next).toMatchObject({ revision: 2, isShown: true });
		expect(merge(BASE, next.edits).texts.en.contact_title).toBe("Write to me");
	});
});

describe("ADMIN-35 the door to the content", () => {
	it.each([
		["GET", PATH],
		["PUT", PATH],
		["POST", RESTORE],
	])("tells and takes nothing from a stranger: %s %s", async (method, path) => {
		await append(env.DB, 0, HELLO);
		const body = method === "GET" ? {} : { body: { from: 1, edits: COLOUR, revision: 0 } };
		const response = await ask("", path, { method, ...body });
		expect(response.status).toBe(401);
		expect(response.headers.get("cache-control")).toBe("no-store");
		await expect(response.text()).resolves.not.toContain("Write to me");
		await expect(rows("SELECT revision FROM content")).resolves.toHaveLength(1);
	});

	it.each<[string, Asking, number]>([
		["another site", { headers: { origin: "https://evil.test" } }, 403],
		["a page without an origin", { headers: { origin: "null" } }, 403],
		["the blog", { headers: { origin: "http://blog.localhost:5200" } }, 403],
		["a form", { headers: { "content-type": "text/plain" } }, 415],
		["something like JSON", { headers: { "content-type": "application/jsonp" } }, 415],
		["no JSON", { body: "{" }, 400],
		["nothing", { body: "null" }, 400],
		["no number", { body: { from: "0", edits: {} } }, 400],
		["half a number", { body: { from: 0.5, edits: {} } }, 400],
		["other changes", { body: { from: 0, edits: { html: "<b>" } } }, 400],
		["too much", { body: { from: 0, edits: {}, more: "a".repeat(65_536) } }, 413],
		["another method", { method: "PATCH" }, 405],
	])("refuses %s", async (_, asking, status) => {
		const cookie = await signIn();
		const response = await ask(cookie, PATH, {
			method: "PUT",
			body: { from: 0, edits: HELLO },
			...asking,
		});
		expect(response.status).toBe(status);
		await expect(rows("SELECT revision FROM content")).resolves.toStrictEqual([]);
	});

	it("refuses a revision that is no number", async () => {
		expect((await bringBack(await signIn(), 0, "1")).status).toBe(400);
	});

	it("keeps the words of the database in the log", async () => {
		const log = vi.spyOn(console, "error").mockReturnValue();
		const cookie = await signIn();
		// Whether it is the owner is asked first, and works.
		const DB = database((sql) => (sql.includes("content") ? away(sql) : env.DB.prepare(sql)));
		const response = await ask(cookie, PATH, { bindings: { ...READY, DB } });
		expect(response.status).toBe(502);
		await expect(response.text()).resolves.not.toContain("SECRET");
		expect(String(log.mock.calls[0])).toContain("SECRET");
	});
});
