/** Search Console behind the gate of the admin pages. Google itself is made up here. */
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { Google } from "#/domain/seo.ts";
import { OWNER } from "#/server/admin/auth.ts";
import type { Fetch } from "#/server/admin/cloudflare.ts";
import { makeGoogle } from "#/server/admin/google.ts";
import { admin, type AdminBindings } from "#/server/admin/index.ts";

import { migrate } from "./setup.ts";

const TOKENS = "https://oauth2.googleapis.com/token";
const PROPERTY = "https://www.googleapis.com/webmasters/v3/sites/sc-domain%3Amarkos.cat";
const NOW = new Date("2026-12-28T05:00:00Z");
const EMAIL = "reader@site.iam.gserviceaccount.com";

interface Made {
	readonly secret: string;
	readonly pem: string;
	readonly publicKey: CryptoKey;
}

/** A new key for each test, since the last token is kept for as long as its key is the same. */
const makeAccount = async (): Promise<Made> => {
	const { privateKey, publicKey } = await crypto.subtle.generateKey(
		{
			name: "RSASSA-PKCS1-v1_5",
			modulusLength: 2048,
			publicExponent: new Uint8Array([1, 0, 1]),
			hash: "SHA-256",
		},
		true,
		["sign", "verify"],
	);
	const der = new Uint8Array(await crypto.subtle.exportKey("pkcs8", privateKey));
	const lines = btoa(String.fromCodePoint(...der)).replaceAll(/.{64}/gu, "$&\n");
	const pem = `-----BEGIN PRIVATE KEY-----\n${lines}\n-----END PRIVATE KEY-----\n`;
	return {
		secret: JSON.stringify({
			type: "service_account",
			client_email: EMAIL,
			private_key: pem,
			token_uri: "https://elsewhere.test/token",
		}),
		pem,
		publicKey,
	};
};

const HIT = { clicks: 3, impressions: 60, ctr: 0.05, position: 4.5 };
type Body = Readonly<Record<string, unknown>> & { readonly dimensions?: readonly string[] };

interface Asked {
	readonly tokens: URLSearchParams[];
	readonly bodies: Body[];
	readonly headers: Headers[];
}

/** A Google that answers everything, and remembers what it was asked. */
const google = (
	answers: { readonly api?: () => Response; readonly token?: () => Response } = {},
) => {
	const asked: Asked = { tokens: [], bodies: [], headers: [] };
	const http = vi.fn<Fetch>((url, init) => {
		if (url === TOKENS) {
			asked.tokens.push(init?.body as URLSearchParams);
			return Promise.resolve(
				answers.token?.() ?? Response.json({ access_token: "TOKEN", expires_in: 3600 }),
			);
		}
		asked.headers.push(new Headers(init?.headers));
		if (answers.api) {
			return Promise.resolve(answers.api());
		}
		if (url === `${PROPERTY}/sitemaps`) {
			return Promise.resolve(
				Response.json({
					sitemap: [
						{
							path: "https://markos.cat/sitemap.xml",
							lastDownloaded: "2026-12-27T01:00:00.000Z",
							isPending: false,
							errors: "1",
							warnings: "2",
							contents: [{ type: "web", submitted: "2" }],
						},
						{ path: "https://blog.markos.cat/sitemap.xml", isPending: true },
					],
				}),
			);
		}
		expect(url).toBe(`${PROPERTY}/searchAnalytics/query`);
		const body = JSON.parse(init?.body as string) as Body;
		asked.bodies.push(body);
		const [dimension] = body.dimensions ?? [];
		return Promise.resolve(
			Response.json({
				rows: [
					{
						...HIT,
						...(dimension && { keys: [dimension === "date" ? "2026-12-26" : `a ${dimension}`] }),
					},
				],
				...(dimension === "date" && { metadata: { first_incomplete_date: "2026-12-26" } }),
			}),
		);
	});
	return { http, asked };
};

const decode = (part = ""): string => atob(part.replaceAll("-", "+").replaceAll("_", "/"));

afterEach(() => {
	vi.restoreAllMocks();
});

describe("ADMIN-24 asking Google", () => {
	it("signs a request that only asks to read, with the key of the account", async () => {
		const { secret, publicKey } = await makeAccount();
		const { http, asked } = google();
		await makeGoogle(secret, http)({ range: "week", host: "all" }, NOW);

		const [form] = asked.tokens;
		expect(form?.get("grant_type")).toBe("urn:ietf:params:oauth:grant-type:jwt-bearer");
		const [header, claims, signature] = form?.get("assertion")?.split(".") ?? [];
		expect(JSON.parse(decode(header))).toStrictEqual({ alg: "RS256", typ: "JWT" });
		const iat = NOW.getTime() / 1000;
		expect(JSON.parse(decode(claims))).toStrictEqual({
			iss: EMAIL,
			scope: "https://www.googleapis.com/auth/webmasters.readonly",
			aud: TOKENS,
			iat,
			exp: iat + 3600,
		});
		await expect(
			crypto.subtle.verify(
				"RSASSA-PKCS1-v1_5",
				publicKey,
				Uint8Array.from(decode(signature), (byte) => byte.codePointAt(0) ?? 0),
				new TextEncoder().encode(`${header}.${claims}`),
			),
		).resolves.toBe(true);
		for (const headers of asked.headers) {
			expect(headers.get("authorization")).toBe("Bearer TOKEN");
		}
	});

	it("keeps a token until shortly before it ends", async () => {
		const { secret } = await makeAccount();
		const { http, asked } = google();
		const ask = makeGoogle(secret, http);
		const question = { range: "week", host: "all" } as const;
		await ask(question, NOW);
		await ask(question, new Date(NOW.getTime() + 3539 * 1000));
		expect(asked.tokens).toHaveLength(1);
		await ask(question, new Date(NOW.getTime() + 3540 * 1000));
		expect(asked.tokens).toHaveLength(2);
		await makeGoogle((await makeAccount()).secret, http)(question, NOW);
		expect(asked.tokens).toHaveLength(3);
	});

	it("forgets a token that Google no longer takes", async () => {
		const { secret } = await makeAccount();
		const refusing = google({ api: () => new Response("", { status: 401 }) });
		const question = { range: "week", host: "all" } as const;
		await expect(makeGoogle(secret, refusing.http)(question, NOW)).rejects.toThrow("401");
		const { http, asked } = google();
		await makeGoogle(secret, http)(question, NOW);
		expect(asked.tokens).toHaveLength(1);
	});
});

describe("ADMIN-25 what Google knows", () => {
	it("brings it together, for the days as California counts them", async () => {
		const { http, asked } = google();
		const ask = makeGoogle((await makeAccount()).secret, http);
		const result = await ask({ range: "week", host: "all" }, NOW);
		expect(result).toStrictEqual({
			total: HIT,
			days: [
				...["21", "22", "23", "24", "25"].map((day) => ({
					at: `2026-12-${day}`,
					clicks: 0,
					impressions: 0,
				})),
				{ at: "2026-12-26", clicks: 3, impressions: 60 },
			],
			unfinished: "2026-12-26",
			queries: [{ name: "a query", ...HIT }],
			pages: [{ name: "a page", ...HIT }],
			sitemaps: [
				{
					url: "https://markos.cat/sitemap.xml",
					read: "2026-12-27T01:00:00.000Z",
					isPending: false,
					pages: 2,
					errors: 1,
					warnings: 2,
				},
				{
					url: "https://blog.markos.cat/sitemap.xml",
					read: "",
					isPending: true,
					pages: 0,
					errors: 0,
					warnings: 0,
				},
			],
		} satisfies Google);
		expect(asked.bodies).toHaveLength(4);
		for (const body of asked.bodies) {
			// It is still the 27th there.
			expect(body).toMatchObject({ startDate: "2026-12-21", endDate: "2026-12-27" });
			expect(body).not.toHaveProperty("dimensionFilterGroups");
		}
	});

	it("asks for the pages of one host, and shows only its sitemap", async () => {
		const { http, asked } = google();
		const ask = makeGoogle((await makeAccount()).secret, http);
		const { sitemaps } = await ask({ range: "day", host: "site" }, NOW);
		expect(sitemaps.map(({ url }) => url)).toStrictEqual(["https://markos.cat/sitemap.xml"]);
		for (const body of asked.bodies) {
			expect(body).toMatchObject({
				startDate: "2026-12-26",
				endDate: "2026-12-27",
				dimensionFilterGroups: [
					{
						filters: [
							{
								dimension: "page",
								operator: "includingRegex",
								expression: String.raw`^https?://markos\.cat/`,
							},
						],
					},
				],
			});
		}
	});

	it("has zeros while nobody has found the site", async () => {
		const { http } = google({ api: () => Response.json({}) });
		const ask = makeGoogle((await makeAccount()).secret, http);
		await expect(ask({ range: "month", host: "blog" }, NOW)).resolves.toStrictEqual({
			total: { clicks: 0, impressions: 0, ctr: 0, position: 0 },
			days: [],
			unfinished: "",
			queries: [],
			pages: [],
			sitemaps: [],
		});
	});
});

describe("ADMIN-26 the endpoint", () => {
	const ORIGIN = "https://markos.cat";
	const BETTER_AUTH_SECRET = "a-secret-of-this-test-that-is-long-enough";
	const READY: AdminBindings = {
		DB: env.DB,
		LIMITER: env.LIMITER,
		BETTER_AUTH_SECRET,
		GITHUB_CLIENT_ID: "client",
		GITHUB_CLIENT_SECRET: "hidden",
	};
	const PATH = "/api/admin/google?range=week&host=all";
	let cookie = "";

	const get = (path: string, bindings: Partial<AdminBindings>, http?: Fetch, as = cookie) =>
		admin(
			new Request(`${ORIGIN}${path}`, { headers: { cookie: as } }),
			{ ...READY, ...bindings },
			http,
		);

	beforeAll(migrate);

	/** Puts the owner's session where Better Auth looks for it, with its cookie signed as it does. */
	beforeEach(async () => {
		const now = new Date().toISOString();
		const later = new Date(Date.now() + 86_400_000).toISOString();
		await env.DB.batch([
			...["session", "account", "user"].map((table) => env.DB.prepare(`DELETE FROM ${table}`)),
			env.DB.prepare("INSERT INTO user VALUES ('me', 'Me', 'me@site.test', 1, NULL, ?1, ?1)").bind(
				now,
			),
			env.DB.prepare(
				"INSERT INTO account (id, accountId, providerId, userId, createdAt, updatedAt) VALUES ('a', ?2, 'github', 'me', ?1, ?1)",
			).bind(now, OWNER),
			env.DB.prepare(
				"INSERT INTO session (id, expiresAt, token, createdAt, updatedAt, userId) VALUES ('s', ?2, 'session', ?1, ?1, 'me')",
			).bind(now, later),
		]);
		const utf8 = new TextEncoder();
		const key = await crypto.subtle.importKey(
			"raw",
			utf8.encode(BETTER_AUTH_SECRET),
			{ name: "HMAC", hash: "SHA-256" },
			false,
			["sign"],
		);
		const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, utf8.encode("session")));
		const value = encodeURIComponent(`session.${btoa(String.fromCodePoint(...signature))}`);
		cookie = `__Secure-better-auth.session_token=${value}`;
	});

	it("tells a stranger nothing, and does not ask Google", async () => {
		const { secret } = await makeAccount();
		const { http } = google();
		const response = await get(PATH, { GOOGLE_SERVICE_ACCOUNT: secret }, http, "");
		expect(response.status).toBe(401);
		expect(http).not.toHaveBeenCalled();
	});

	it("answers the owner, also without the statistics of Cloudflare", async () => {
		const { secret } = await makeAccount();
		const response = await get(PATH, { GOOGLE_SERVICE_ACCOUNT: secret }, google().http);
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe("no-store");
		await expect(response.json()).resolves.toMatchObject({ total: HIT });
	});

	it("says when it is not set up, and what it does not understand", async () => {
		const { http } = google();
		expect((await get(PATH, {}, http)).status).toBe(503);
		expect((await get("/api/admin/google?range=year&host=all", {}, http)).status).toBe(400);
		expect((await get("/api/admin/google?range=day", {}, http)).status).toBe(400);
		expect(http).not.toHaveBeenCalled();
	});

	it("keeps Google's reason in the log, and the key out of it", async () => {
		const log = vi.spyOn(console, "error").mockReturnValue();
		const { secret, pem } = await makeAccount();
		const refusal = () => Response.json({ error: { message: "REASON" } }, { status: 403 });
		const half = pem.slice(0, 200);
		for (const [account, http, reason] of [
			[secret, google({ token: refusal }).http, "REASON"],
			[secret, google({ api: refusal }).http, "REASON"],
			[pem, google().http, "is not the JSON key"],
			["null", google().http, "is not the JSON key"],
			[JSON.stringify({ client_email: EMAIL, private_key: half }), google().http, "cannot be read"],
		] as const) {
			const response = await get(PATH, { GOOGLE_SERVICE_ACCOUNT: account }, http);
			expect(response.status).toBe(502);
			await expect(response.text()).resolves.not.toContain(reason);
			const line = String(log.mock.lastCall?.[0]);
			expect(line).toContain(reason);
			expect(line).not.toContain("TOKEN");
			expect(line).not.toContain("BEGIN PRIVATE KEY");
			expect(line).not.toContain(pem.slice(40, 60));
		}
		expect(log).toHaveBeenCalledTimes(5);
	});
});
