import { queryOptions } from "@tanstack/react-query";

import type { Health, Host, Range, Search, Step, Traffic } from "#/domain/admin.ts";

export interface View {
	readonly range: Range;
	readonly host: Host;
}

/** The parts of the admin pages, in the order in which they are shown. */
export const TABS = { visitors: "访客", health: "运行状况", seo: "SEO", content: "内容" } as const;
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
