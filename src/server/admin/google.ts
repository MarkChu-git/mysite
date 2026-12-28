/** Asks Google Search Console how the site does in the results. */
import { HOSTS, RANGES, type Host, type Range } from "#/domain/admin.ts";
import { searchDaysOf, type Google, type Hit, type Sitemap } from "#/domain/seo.ts";

import type { Fetch, Question } from "./cloudflare.ts";

const TOKENS = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
/** The whole domain, which has the blog in it. */
const PROPERTY = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent("sc-domain:markos.cat")}`;
const HOUR_S = 3600;
const DAY_MS = 86_400_000;
/** A token that ends while a question is on its way would be refused. */
const MARGIN_MS = 60_000;

/** What Google says when it refuses. Only the log gets to see it. */
export class GoogleError extends Error {
	override readonly name = "GoogleError";
}

interface Account {
	readonly client_email: string;
	readonly private_key: string;
}

/** The error of a broken key has a piece of the key in it, so this one says it in its own words. */
const accountOf = (secret: string): Account => {
	let account: Partial<Account> | null = null;
	try {
		account = JSON.parse(secret) as Partial<Account> | null;
	} catch {
		// It says so below.
	}
	const { client_email, private_key } = account ?? {};
	if (typeof client_email !== "string" || typeof private_key !== "string") {
		throw new GoogleError("GOOGLE_SERVICE_ACCOUNT is not the JSON key of a service account");
	}
	return { client_email, private_key };
};

const base64url = (bytes: Uint8Array): string =>
	btoa(String.fromCodePoint(...bytes))
		.replaceAll("+", "-")
		.replaceAll("/", "_")
		.replaceAll("=", "");

const utf8 = new TextEncoder();

const importKey = async (pem: string): Promise<CryptoKey> => {
	try {
		const der = atob(pem.replaceAll(/-----[^-]+-----|\s/gu, ""));
		return await crypto.subtle.importKey(
			"pkcs8",
			Uint8Array.from(der, (byte) => byte.codePointAt(0) ?? 0),
			{ name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
			false,
			["sign"],
		);
	} catch {
		throw new GoogleError("The private key in GOOGLE_SERVICE_ACCOUNT cannot be read");
	}
};

/** A note, signed with the account's key, that asks for permission to read. */
const signedRequest = async ({ client_email, private_key }: Account, now: Date) => {
	const iat = Math.floor(now.getTime() / 1000);
	const text = [
		{ alg: "RS256", typ: "JWT" },
		{ iss: client_email, scope: SCOPE, aud: TOKENS, iat, exp: iat + HOUR_S },
	]
		.map((part) => base64url(utf8.encode(JSON.stringify(part))))
		.join(".");
	const key = await importKey(private_key);
	const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, utf8.encode(text));
	return `${text}.${base64url(new Uint8Array(signature))}`;
};

/** Reads an answer. A refusal becomes an error with Google's reason, cut short. */
const read = async <T>(response: Response): Promise<T> => {
	if (response.ok) {
		return response.json<T>();
	}
	const text = await response.text();
	throw new GoogleError(`Google answered ${response.status}: ${text.slice(0, 300)}`);
};

/** The last token, for as long as this isolate lives. Another key does not get it. */
let known: { readonly secret: string; readonly token: string; readonly until: number } | undefined;

const tokenFor = async (secret: string, http: Fetch, now: Date): Promise<string> => {
	if (known?.secret === secret && now.getTime() < known.until) {
		return known.token;
	}
	const response = await http(TOKENS, {
		method: "POST",
		body: new URLSearchParams({
			grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
			assertion: await signedRequest(accountOf(secret), now),
		}),
		signal: AbortSignal.timeout(20_000),
	});
	const { access_token: token, expires_in: seconds } = await read<{
		readonly access_token: string;
		readonly expires_in: number;
	}>(response);
	known = { secret, token, until: now.getTime() + seconds * 1000 - MARGIN_MS };
	return token;
};

const pacific = new Intl.DateTimeFormat("en-CA", {
	timeZone: "America/Los_Angeles",
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
});

/** Whole days in California, as Google counts them. Today alone is nearly always empty. */
const spanOf = ({ range }: Question, now: Date) => {
	const endDate = pacific.format(now);
	const days = Math.max(2, RANGES[range]);
	const start = new Date(Date.parse(endDate) - (days - 1) * DAY_MS);
	return { startDate: start.toISOString().slice(0, 10), endDate };
};

/** Without a filter Google counts a result once, even if it shows two pages of the site. */
const filterOf = (host: Host) =>
	host === "all"
		? {}
		: {
				dimensionFilterGroups: [
					{
						filters: [
							{
								dimension: "page",
								operator: "includingRegex",
								expression: `^https?://${HOSTS[host][0].replaceAll(".", String.raw`\.`)}/`,
							},
						],
					},
				],
			};

interface Answer {
	readonly rows?: readonly (Omit<Hit, "name"> & { readonly keys?: readonly string[] })[];
	readonly metadata?: { readonly first_incomplete_date?: string };
}

/** Google writes whole numbers as text, and leaves out what it does not know. */
interface SitemapAnswer {
	readonly sitemap?: readonly {
		readonly path: string;
		readonly lastDownloaded?: string;
		readonly isPending?: boolean;
		readonly errors?: string;
		readonly warnings?: string;
		readonly contents?: readonly { readonly submitted?: string }[];
	}[];
}

const hitsOf = ({ rows = [] }: Answer): readonly Hit[] =>
	rows.map(({ keys, clicks, impressions, ctr, position }) => ({
		name: keys?.[0] ?? "",
		clicks,
		impressions,
		ctr,
		position,
	}));

const sitemapsOf = ({ sitemap = [] }: SitemapAnswer, host: Host): readonly Sitemap[] => {
	const hosts: readonly string[] = HOSTS[host];
	return sitemap
		.filter(({ path }) => host === "all" || hosts.includes(new URL(path).hostname))
		.map(({ path, lastDownloaded, isPending, errors, warnings, contents = [] }) => ({
			url: path,
			read: lastDownloaded ?? "",
			isPending: isPending ?? false,
			pages: contents.reduce((sum, { submitted }) => sum + Number(submitted ?? 0), 0),
			errors: Number(errors ?? 0),
			warnings: Number(warnings ?? 0),
		}));
};

export const makeGoogle =
	(secret: string, http: Fetch = fetch) =>
	async (question: Question, now = new Date()): Promise<Google> => {
		const authorization = `Bearer ${await tokenFor(secret, http, now)}`;
		const get = async <T>(path: string, body?: object): Promise<T> => {
			const response = await http(`${PROPERTY}/${path}`, {
				headers: { authorization, "content-type": "application/json" },
				...(body && { method: "POST", body: JSON.stringify(body) }),
				signal: AbortSignal.timeout(20_000),
			});
			if (response.status === 401) {
				// Somebody took the token back, so the next question asks for another one.
				known = undefined;
			}
			return read<T>(response);
		};
		const span = spanOf(question, now);
		const query = (more: object) =>
			get<Answer>("searchAnalytics/query", {
				...span,
				...filterOf(question.host),
				// The last days are not final. Without them the newest number would be days old.
				dataState: "all",
				...more,
			});
		const [total, days, queries, pages, sitemaps] = await Promise.all([
			query({}),
			query({ dimensions: ["date"] }),
			query({ dimensions: ["query"], rowLimit: 200 }),
			query({ dimensions: ["page"], rowLimit: 200 }),
			get<SitemapAnswer>("sitemaps"),
		]);
		const [sum] = hitsOf(total);
		return {
			total: {
				clicks: sum?.clicks ?? 0,
				impressions: sum?.impressions ?? 0,
				ctr: sum?.ctr ?? 0,
				position: sum?.position ?? 0,
			},
			days: searchDaysOf(
				hitsOf(days).map(({ name, clicks, impressions }) => ({ at: name, clicks, impressions })),
				span.startDate,
			),
			unfinished: days.metadata?.first_incomplete_date ?? "",
			queries: hitsOf(queries),
			pages: hitsOf(pages),
			sitemaps: sitemapsOf(sitemaps, question.host),
		};
	};

const isKeyOf = <T extends string>(
	names: Readonly<Record<T, unknown>>,
	text: string | null,
): text is T => text !== null && Object.hasOwn(names, text);

const NO_STORE = { "cache-control": "no-store" };
const refuse = (status: number, title: string): Response =>
	new Response(JSON.stringify({ type: "about:blank", status, title }), {
		status,
		headers: { ...NO_STORE, "content-type": "application/problem+json" },
	});

/** Answers the page of the owner. Whoever calls this has checked that it is the owner. */
export const google = async (
	{ searchParams }: URL,
	secret: string | undefined,
	http: Fetch,
): Promise<Response> => {
	const range = searchParams.get("range");
	const host = searchParams.get("host");
	if (!isKeyOf<Range>(RANGES, range) || !isKeyOf<Host>(HOSTS, host)) {
		return refuse(400, "Bad request");
	}
	if (!secret) {
		return refuse(503, "Search Console is not set up");
	}
	try {
		return Response.json(await makeGoogle(secret, http)({ range, host }), { headers: NO_STORE });
	} catch (error) {
		console.error(JSON.stringify({ message: "Google did not answer", error: String(error) }));
		return refuse(502, "Google did not answer");
	}
};
