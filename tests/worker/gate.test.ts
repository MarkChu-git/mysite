/** The door with the real Better Auth and the real database behind it. */
import { env } from "cloudflare:workers";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { OWNER } from "#/server/admin/auth.ts";
import type { Fetch } from "#/server/admin/cloudflare.ts";
import { admin, type AdminBindings } from "#/server/admin/index.ts";

import { limiter, migrate, rows } from "./setup.ts";

const ORIGIN = "https://markos.cat";
const SECRET = "a-secret-of-this-test-that-is-long-enough";
const TABLES = ["session", "account", "user", "verification"] as const;
const READY: AdminBindings = {
	DB: env.DB,
	LIMITER: limiter(() => true),
	BETTER_AUTH_SECRET: SECRET,
	GITHUB_CLIENT_ID: "client",
	GITHUB_CLIENT_SECRET: "hidden",
	ANALYTICS_TOKEN: "statistics",
};

beforeAll(migrate);

beforeEach(async () => {
	await env.DB.batch(TABLES.map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
});

/** Signs a session token in the way that Better Auth does, with the right secret or another one. */
const cookieFor = async (token: string, secret = SECRET): Promise<string> => {
	const bytes = new TextEncoder();
	const algorithm = { name: "HMAC", hash: "SHA-256" };
	const key = await crypto.subtle.importKey("raw", bytes.encode(secret), algorithm, false, [
		"sign",
	]);
	const signature = await crypto.subtle.sign("HMAC", key, bytes.encode(token));
	const signed = `${token}.${btoa(String.fromCodePoint(...new Uint8Array(signature)))}`;
	return `__Secure-better-auth.session_token=${encodeURIComponent(signed)}`;
};

/** Somebody with a session, however they got it. */
const settle = async (lastsMs = 60_000, account = OWNER, token = "token-of-the-session") => {
	const now = new Date().toISOString();
	const until = new Date(Date.now() + lastsMs).toISOString();
	await env.DB.batch([
		env.DB.prepare("INSERT INTO user VALUES ('u', 'Me', 'me@site.test', 1, NULL, ?1, ?1)").bind(
			now,
		),
		env.DB.prepare(
			"INSERT INTO account (id, accountId, providerId, userId, createdAt, updatedAt) VALUES ('a', ?2, 'github', 'u', ?1, ?1)",
		).bind(now, account),
		env.DB.prepare(
			"INSERT INTO session (id, expiresAt, token, createdAt, updatedAt, userId) VALUES ('s', ?2, ?3, ?1, ?1, 'u')",
		).bind(now, until, token),
	]);
	return token;
};

interface Sent extends RequestInit {
	readonly headers?: Readonly<Record<string, string>>;
}
const send = (path: string, init: Sent = {}, bindings = READY, origin = ORIGIN, http?: Fetch) =>
	admin(new Request(`${origin}${path}`, init), bindings, http);
const statusOf = async (...sent: Parameters<typeof send>) => (await send(...sent)).status;

const signInWith = (body: string, headers: Readonly<Record<string, string>> = {}): Sent => ({
	method: "POST",
	headers: { "content-type": "application/json", origin: ORIGIN, ...headers },
	body,
});
const BEGIN = JSON.stringify({ provider: "github", callbackURL: "/admin" });

describe("the session behind the door", () => {
	it("ADMIN-40 lets in a cookie with the right signature, and no other", async () => {
		const token = await settle();
		const right = { cookie: await cookieFor(token) };
		await expect(statusOf("/api/admin/me", { headers: right })).resolves.toBe(200);
		for (const cookie of [
			await cookieFor(token, "another-secret-that-is-just-as-long-as-ours"),
			await cookieFor("another-token"),
			`__Secure-better-auth.session_token=${token}`,
		]) {
			await expect(statusOf("/api/admin/me", { headers: { cookie } })).resolves.toBe(401);
		}
	});

	it("ADMIN-40 lets in only the owner's account", async () => {
		const cookie = await cookieFor(await settle(60_000, "7"));
		await expect(statusOf("/api/admin/me", { headers: { cookie } })).resolves.toBe(401);
	});

	it("ADMIN-41 forgets a session as soon as its time has passed", async () => {
		const cookie = await cookieFor(await settle());
		await expect(statusOf("/api/admin/me", { headers: { cookie } })).resolves.toBe(200);
		const past = new Date(Date.now() - 1000).toISOString();
		await env.DB.prepare("UPDATE session SET expiresAt = ?").bind(past).run();
		await expect(statusOf("/api/admin/me", { headers: { cookie } })).resolves.toBe(401);
	});

	it("ADMIN-43 does nothing for another site, although the cookie is right", async () => {
		const cookie = await cookieFor(await settle());
		const http = vi.fn<Fetch>();
		const from = (site: string) => ({ cookie, "sec-fetch-site": site });
		const traffic = "/api/admin/traffic?range=day&host=all";
		for (const site of ["cross-site", "same-site", "none"]) {
			await expect(statusOf(traffic, { headers: from(site) }, READY, ORIGIN, http)).resolves.toBe(
				403,
			);
		}
		expect(http).not.toHaveBeenCalled();
		await expect(statusOf("/api/admin/me", { headers: from("same-origin") })).resolves.toBe(200);
		const write = { method: "PUT", body: "{}" };
		const json = { cookie, "content-type": "application/json" };
		const content = "/api/admin/content";
		await expect(statusOf(content, { ...write, headers: json })).resolves.toBe(403);
		await expect(
			statusOf(content, { ...write, headers: { ...json, origin: "https://evil.test" } }),
		).resolves.toBe(403);
		const plain = { cookie, "content-type": "text/plain", origin: ORIGIN };
		await expect(statusOf(content, { ...write, headers: plain })).resolves.toBe(415);
	});
});

describe("the way to Better Auth", () => {
	it.each([
		["GET", "get-session"],
		["GET", "error"],
		["GET", "sign-out"],
		["GET", "sign-in/social"],
		["GET", "callback/google"],
		["POST", "callback/github"],
		["POST", "sign-out/"],
		["POST", "sign-in/email"],
		["POST", "sign-up/email"],
		["POST", "update-user"],
		["POST", "delete-user"],
		["POST", "link-social"],
	])("ADMIN-45 does not exist for %s %s", async (method, path) => {
		const cookie = await cookieFor(await settle());
		const limit = vi.fn(() => true);
		const response = await send(
			`/api/auth/${path}`,
			{ method, headers: { cookie, origin: ORIGIN } },
			{ ...READY, LIMITER: limiter(limit) },
		);
		expect(response.status).toBe(404);
		await expect(response.json()).resolves.toMatchObject({ title: "Not found" });
		expect(limit).not.toHaveBeenCalled();
	});

	it.each(["https://www.markos.cat", "https://mysite.someone.workers.dev", "http://markos.cat"])(
		"ADMIN-45 there is no door at %s",
		async (origin) => {
			const cookie = await cookieFor(await settle());
			const headers = { cookie, origin };
			await expect(statusOf("/api/admin/me", { headers }, READY, origin)).resolves.toBe(404);
			await expect(
				statusOf("/api/admin/me", { headers }, { ...READY, BETTER_AUTH_SECRET: "" }, origin),
			).resolves.toBe(404);
			const begin = signInWith(BEGIN, { origin });
			await expect(statusOf("/api/auth/sign-in/social", begin, READY, origin)).resolves.toBe(404);
		},
	);

	it("ADMIN-45 there is one on the machine of a developer", async () => {
		for (const origin of ["http://localhost:5173", "http://127.0.0.1:8787"]) {
			await expect(statusOf("/api/admin/me", {}, READY, origin)).resolves.toBe(401);
			const begin = signInWith(BEGIN, { origin });
			await expect(statusOf("/api/auth/sign-in/social", begin, READY, origin)).resolves.toBe(200);
		}
	});

	it("ADMIN-46 twenty beginnings leave nothing behind", async () => {
		const statuses = await Promise.all(
			Array.from({ length: 20 }, () => statusOf("/api/auth/sign-in/social", signInWith(BEGIN))),
		);
		expect(new Set(statuses)).toStrictEqual(new Set([200]));
		for (const table of TABLES) {
			await expect(rows(`SELECT id FROM ${table}`)).resolves.toStrictEqual([]);
		}
	});

	it("ADMIN-46 is shut for an address that asks too often", async () => {
		const keys: string[] = [];
		const LIMITER = limiter((key) => keys.push(key) > 0 && !key.endsWith("192.0.2.9"));
		const from = (ip: string) => signInWith(BEGIN, { "cf-connecting-ip": ip });
		const path = "/api/auth/sign-in/social";
		await expect(statusOf(path, from("192.0.2.9"), { ...READY, LIMITER })).resolves.toBe(429);
		await expect(statusOf(path, from("192.0.2.8"), { ...READY, LIMITER })).resolves.toBe(200);
		expect(keys).toStrictEqual(["auth:192.0.2.9", "auth:192.0.2.8"]);
	});

	it("ADMIN-46 takes no more than 4 KB, whatever the sender says", async () => {
		const path = "/api/auth/sign-in/social";
		const long = (length: number) =>
			`${BEGIN.slice(0, -1)},"more":"${"x".repeat(length - BEGIN.length - 10)}"}`;
		expect(long(4096)).toHaveLength(4096);
		await expect(statusOf(path, signInWith(long(4096)))).resolves.toBe(200);
		await expect(statusOf(path, signInWith(long(4097)))).resolves.toBe(413);
		// Without a length, and with more than anybody would wait for.
		let sent = 0;
		const endless = new ReadableStream<Uint8Array>({
			pull: (controller) => {
				sent += 1;
				controller.enqueue(new Uint8Array(1024));
			},
		});
		await expect(statusOf(path, { ...signInWith(""), body: endless })).resolves.toBe(413);
		expect(sent).toBeLessThan(10);
	});
});
