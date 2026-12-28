/** Everything behind `/api/auth` and `/api/admin`. It loads only when somebody asks for it. */
import { SITE_URL } from "#/content/site.ts";
import { HOSTS, RANGES, type Host, type Range } from "#/domain/admin.ts";
import { isHome, type Refusal } from "#/domain/gate.ts";

import { makeAuth, type Auth } from "./auth.ts";
import { makeCloudflare, type Fetch, type Question } from "./cloudflare.ts";
import { content, isContent } from "./content.ts";
import { ask } from "./door.ts";
import { google } from "./google.ts";

export interface AdminBindings {
	readonly DB: D1Database;
	readonly LIMITER: RateLimit;
	/** Signs the sessions of the admin pages. Without these three nobody can sign in. */
	readonly BETTER_AUTH_SECRET?: string;
	readonly GITHUB_CLIENT_ID?: string;
	readonly GITHUB_CLIENT_SECRET?: string;
	/** Reads the statistics, and nothing else. */
	readonly ANALYTICS_TOKEN?: string;
	/** The JSON key of a Google service account, which may read Search Console and nothing else. */
	readonly GOOGLE_SERVICE_ACCOUNT?: string;
}

const answer = (body: unknown, status = 200): Response =>
	Response.json(body, { status, headers: { "cache-control": "no-store" } });

const problem = (status: number, title: string): Response =>
	Response.json(
		{ type: "about:blank", status, title },
		{
			status,
			headers: { "cache-control": "no-store", "content-type": "application/problem+json" },
		},
	);

const auths = new WeakMap<D1Database, Map<string, Auth>>();

const authFor = (env: AdminBindings, origin: string): Auth | undefined => {
	const { BETTER_AUTH_SECRET, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET } = env;
	if (!BETTER_AUTH_SECRET || !GITHUB_CLIENT_ID || !GITHUB_CLIENT_SECRET) {
		return undefined;
	}
	const known = auths.get(env.DB) ?? new Map<string, Auth>();
	auths.set(env.DB, known);
	const auth =
		known.get(origin) ??
		makeAuth(env.DB, { BETTER_AUTH_SECRET, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET }, origin);
	known.set(origin, auth);
	return auth;
};

const isRange = (text: string | null): text is Range =>
	text !== null && Object.hasOwn(RANGES, text);
const isHost = (text: string | null): text is Host => text !== null && Object.hasOwn(HOSTS, text);
const IP = /^[\da-f.:]{3,45}$/iu;

const data = async (
	{ pathname, searchParams }: URL,
	token: string,
	own: string,
	http: Fetch,
): Promise<Response> => {
	const range = searchParams.get("range");
	const host = searchParams.get("host");
	if (!isRange(range) || !isHost(host)) {
		return problem(400, "Bad request");
	}
	const question: Question = { range, host };
	const cloudflare = makeCloudflare(token, own, http);
	switch (pathname) {
		case "/api/admin/traffic": {
			return answer(await cloudflare.traffic(question));
		}
		case "/api/admin/visitor": {
			const ip = searchParams.get("ip") ?? "";
			return IP.test(ip)
				? answer(await cloudflare.steps(question, ip))
				: problem(400, "Bad request");
		}
		case "/api/admin/health": {
			return answer(await cloudflare.health(question));
		}
		case "/api/admin/search": {
			return answer(await cloudflare.search(question));
		}
		default: {
			return problem(404, "Not found");
		}
	}
};

const REFUSALS: Readonly<Record<Refusal, string>> = {
	401: "Sign in first",
	403: "Not from another site",
	404: "Not found",
	405: "Method not allowed",
	413: "Too large",
	415: "Only JSON",
	429: "Too many requests",
	503: "Signing in is not set up",
};

/** One gate in front of everything: without the owner's session there is nothing but a refusal. */
export const admin = async (
	request: Request,
	env: AdminBindings,
	http: Fetch = fetch,
): Promise<Response> => {
	const url = new URL(request.url);
	// Better Auth trusts the origin that it is made for, so it is made for no other.
	const auth = isHome(url.origin, SITE_URL) ? authFor(env, url.origin) : undefined;
	const door = await ask(request, env, auth);
	const edit = async () => {
		const { status, body } = await content(request, env.DB);
		return answer(body, status);
	};
	switch (door.type) {
		case "refuse": {
			return problem(door.status, REFUSALS[door.status]);
		}
		case "handOver": {
			return door.auth.handler(door.request);
		}
		case "write": {
			return edit();
		}
		case "read": {
			break;
		}
	}
	if (url.pathname === "/api/admin/me") {
		return answer({ isOwner: true });
	}
	if (isContent(url.pathname)) {
		return edit();
	}
	if (url.pathname === "/api/admin/google") {
		return google(url, env.GOOGLE_SERVICE_ACCOUNT, http);
	}
	if (!env.ANALYTICS_TOKEN) {
		return problem(503, "The statistics are not set up");
	}
	try {
		return await data(
			url,
			env.ANALYTICS_TOKEN,
			request.headers.get("cf-connecting-ip") ?? "",
			http,
		);
	} catch (error) {
		console.error(JSON.stringify({ message: "Cloudflare did not answer", error: String(error) }));
		return problem(502, "Cloudflare did not answer");
	}
};
