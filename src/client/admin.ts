import { queryOptions } from "@tanstack/react-query";

import { SITE_URL } from "#/content/site.ts";
import type { Health, Host, Range, Search, Step, Traffic } from "#/domain/admin.ts";
import type { Desk, Edits } from "#/domain/content.ts";
import { reportsOf, type Google, type PageFacts } from "#/domain/seo.ts";

export interface View {
	readonly range: Range;
	readonly host: Host;
}

/** The parts of the admin pages, in the order in which they are shown. */
export const TABS = { visitors: "流量", health: "监控", seo: "SEO", content: "内容" } as const;
export type Tab = keyof typeof TABS;

/** All that the address of an admin page says. */
export interface State extends View {
	readonly tab: Tab;
}

/** An answer of the server that is not what was asked for. */
export class RefusedError extends Error {
	override readonly name = "RefusedError";
	readonly status: number;

	constructor(status: number) {
		super(`The server answered ${status}`);
		this.status = status;
	}
}

export const ask = async <T>(path: string, init?: RequestInit): Promise<T> => {
	const response = await fetch(`/api/admin/${path}`, init);
	if (!response.ok) {
		throw new RefusedError(response.status);
	}
	return response.json();
};

const FRESH_MS = 60_000;

/** One part of the statistics. It is asked for again every minute while it is looked at. */
const statistics = <T>(part: string, view: View, more: Readonly<Record<string, string>> = {}) =>
	queryOptions({
		queryKey: ["admin", part, view, more],
		queryFn: () => ask<T>(`${part}?${new URLSearchParams({ ...view, ...more }).toString()}`),
		staleTime: FRESH_MS,
		refetchInterval: FRESH_MS,
	});

export const me = queryOptions({
	queryKey: ["admin", "me"],
	queryFn: () => ask<{ readonly isOwner: true }>("me"),
	staleTime: Infinity,
});
export const traffic = (view: View) => statistics<Traffic>("traffic", view);
export const health = (view: View) => statistics<Health>("health", view);
export const search = (view: View) => statistics<Search>("search", view);
export const visitor = (view: View, ip: string) =>
	statistics<readonly Step[]>("visitor", view, { ip });

/** Google counts once a day, so there is no use in asking it every minute. */
export const google = (view: View) =>
	queryOptions({
		queryKey: ["admin", "google", view],
		queryFn: () => ask<Google>(`google?${new URLSearchParams({ ...view }).toString()}`),
		staleTime: 10 * FRESH_MS,
	});

/** Reads from a page what `src/domain/seo.ts` judges. Nothing of the page runs. */
const readPage = async (path: string): Promise<PageFacts> => {
	const response = await fetch(path, { cache: "no-store", credentials: "omit" });
	const page = new DOMParser().parseFromString(await response.text(), "text/html");
	const all = (selector: string, attribute: string) =>
		[...page.querySelectorAll(selector)].map((element) => element.getAttribute(attribute) ?? "");
	const texts = (selector: string) =>
		[...page.querySelectorAll(selector)].map(({ textContent }) => textContent.trim());
	return {
		url: new URL(path, SITE_URL).href,
		status: response.status,
		language: page.documentElement.lang,
		title: page.title,
		description: all('meta[name="description"]', "content")[0] ?? "",
		headings: texts("h1"),
		canonicals: all('link[rel="canonical"]', "href"),
		alternates: [...page.querySelectorAll('link[rel="alternate"][hreflang]')].map((link) => ({
			language: link.getAttribute("hreflang") ?? "",
			url: link.getAttribute("href") ?? "",
		})),
		image: all('meta[property="og:image"]', "content")[0] ?? "",
		data: texts('script[type="application/ld+json"]'),
		robots: [
			...all('meta[name="robots"], meta[name="googlebot"]', "content"),
			...[response.headers.get("x-robots-tag") ?? ""].filter((rule) => rule !== ""),
		],
	};
};

const readSitemap = async (): Promise<readonly string[] | undefined> => {
	const response = await fetch("/sitemap.xml", { cache: "no-store" });
	const sitemap = new DOMParser().parseFromString(await response.text(), "text/xml");
	return !response.ok || sitemap.querySelector("parsererror") !== null
		? undefined
		: [...sitemap.querySelectorAll("url > loc")].map(({ textContent }) => textContent.trim());
};

/** Looks at the site's own pages the way a search engine does. Only when asked, since it is a visit. */
export const pageCheck = queryOptions({
	queryKey: ["admin", "pages"],
	queryFn: async () => {
		const [pages, robots, sitemap] = await Promise.all([
			Promise.all(["/", "/zh"].map(readPage)),
			fetch("/robots.txt", { cache: "no-store" }),
			readSitemap(),
		]);
		return reportsOf(pages, {
			robots: { status: robots.status, text: await robots.text() },
			sitemap,
		});
	},
	staleTime: Infinity,
});

const PATIENCE_MS = 15_000;

/** The content is asked for once. Nothing may change under the hands of somebody who writes. */
export const loadDesk = () => ask<Desk>("content");
export const content = queryOptions({
	queryKey: ["admin", "content"],
	queryFn: loadDesk,
	staleTime: Infinity,
	gcTime: 0,
	refetchOnReconnect: false,
	refetchOnWindowFocus: false,
});

const send = (path: string, method: string, body: object): Promise<Desk> =>
	ask(path, {
		method,
		headers: { "content-type": "application/json" },
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(PATIENCE_MS),
	});

/** Publishes changes. `from` is the revision that they began from. */
export const publish = (from: number, edits: Edits) => send("content", "PUT", { from, edits });
/** Publishes an older revision again. 0 is the text in the repository. */
export const restore = (from: number, revision: number) =>
	send("content/restore", "POST", { from, revision });

const post = async (path: string, body: object): Promise<Response> => {
	const response = await fetch(`/api/auth/${path}`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(body),
	});
	if (!response.ok) {
		throw new RefusedError(response.status);
	}
	return response;
};

/** Goes to GitHub, which sends the owner back here. */
export const signIn = async (): Promise<void> => {
	const response = await post("sign-in/social", {
		provider: "github",
		callbackURL: "/admin",
		errorCallbackURL: "/admin",
	});
	const { url } = await response.json<{ readonly url: string }>();
	location.assign(url);
};

export const signOut = async (): Promise<void> => {
	await post("sign-out", {});
	location.assign("/admin");
};
