/**
 * Who may pass the door of the admin pages, as a pure function.
 *
 * The server tells it what it knows about a request. The door refuses, lets it in, or asks for one
 * more fact, and nothing private is touched before it has said so. The facts that cost something
 * are asked for one at a time, so the order is a part of what is checked: `formal/gate.tla.ts`
 * tries it against an attacker, and `formal/proofs/gate.dfy` proves the same for any number of
 * people, sessions and requests. For that, LemmaScript turns every function marked with `verify`
 * into Dafny.
 */

/** GitHub's number for the owner. It stays the same when the name changes. */
export const OWNER = "182319871";

/** Whether GitHub's number for somebody is the owner's. Nobody else even becomes a user. */
//@ verify
export const isOwner = (github: string): boolean => github === OWNER;

/** Whether a request was sent to the site itself, or to a copy on the machine of a developer. */
export const isHome = (origin: string, site: string): boolean =>
	origin === site || /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/u.test(origin);

/** What a path leads to. Of Better Auth only three parts exist, and only the content can change. */
export type Place = "start" | "callback" | "leave" | "nowhere" | "figures" | "content";

//@ verify
export const placeOf = (pathname: string): Place => {
	if (pathname === "/api/auth/sign-in/social") {
		return "start";
	}
	if (pathname === "/api/auth/callback/github") {
		return "callback";
	}
	if (pathname === "/api/auth/sign-out") {
		return "leave";
	}
	if (pathname === "/api/admin/content" || pathname.startsWith("/api/admin/content/")) {
		return "content";
	}
	return pathname.startsWith("/api/admin/") ? "figures" : "nowhere";
};

export interface Who {
	/** The cookie is genuine, and its session has neither expired nor been signed out. */
	readonly hasSession: boolean;
	/** GitHub's numbers for the user of this session. */
	readonly accounts: readonly string[];
}

/** What is known about a request when it is at the door. */
export interface Knock {
	/** It was sent to this site, and not to another name that leads to the same server. */
	readonly isHome: boolean;
	/** All the secrets that signing in needs are there. */
	readonly isSetUp: boolean;
	readonly place: Place;
	readonly method: string;
	/** Where this site is, and which site the browser says the request comes from. */
	readonly site: string;
	readonly origin: string | undefined;
	/** What the browser says about the two in `Sec-Fetch-Site`. */
	readonly fetchSite: string | undefined;
	/** The body is JSON, which a form on another site cannot send. */
	readonly isJson: boolean;
	/** The rest is not known until the door asks for it. */
	readonly isWithinLimit: boolean | undefined;
	readonly isSmall: boolean | undefined;
	readonly who: Who | undefined;
}

export type Refusal = 401 | 403 | 404 | 405 | 413 | 415 | 429 | 503;

export type Answer =
	| { readonly type: "refuse"; readonly status: Refusal }
	/** The door has to know `isWithinLimit`, `isSmall` or `who` first. */
	| { readonly type: "count" }
	| { readonly type: "measure" }
	| { readonly type: "identify" }
	/** Better Auth answers. It has nothing private to give away. */
	| { readonly type: "handOver" }
	| { readonly type: "read" }
	| { readonly type: "write" };

/** Whether this is one of the three things that signing in and out need. */
//@ verify
export const isSigning = (place: Place, method: string): boolean =>
	place === "callback"
		? method === "GET"
		: (place === "start" || place === "leave") && method === "POST";

/** Better Auth writes to the database for anybody, so it is kept from most of what is sent. */
//@ verify
const answerToSigning = (knock: Knock): Answer => {
	if (knock.isWithinLimit === undefined) {
		return { type: "count" };
	}
	if (!knock.isWithinLimit) {
		return { type: "refuse", status: 429 };
	}
	if (knock.isSmall === undefined) {
		return { type: "measure" };
	}
	return knock.isSmall ? { type: "handOver" } : { type: "refuse", status: 413 };
};

/** The browser sends the owner's cookie along, whoever wrote the page that asks. */
//@ verify
const answerToOwner = (knock: Knock): Answer => {
	if (knock.method === "GET") {
		return { type: "read" };
	}
	if (knock.place !== "content" || (knock.method !== "PUT" && knock.method !== "POST")) {
		return { type: "refuse", status: 405 };
	}
	if (knock.origin !== knock.site) {
		return { type: "refuse", status: 403 };
	}
	return knock.isJson ? { type: "write" } : { type: "refuse", status: 415 };
};

//@ verify
export const answerTo = (knock: Knock): Answer => {
	if (!knock.isHome) {
		return { type: "refuse", status: 404 };
	}
	if (!knock.isSetUp) {
		return { type: "refuse", status: 503 };
	}
	if (isSigning(knock.place, knock.method)) {
		return answerToSigning(knock);
	}
	if (knock.place !== "figures" && knock.place !== "content") {
		return { type: "refuse", status: 404 };
	}
	if (knock.fetchSite !== undefined && knock.fetchSite !== "same-origin") {
		return { type: "refuse", status: 403 };
	}
	if (knock.who === undefined) {
		return { type: "identify" };
	}
	// A stranger learns nothing else, so this comes before what is wrong with the request.
	if (!knock.who.hasSession || !knock.who.accounts.some((github) => isOwner(github))) {
		return { type: "refuse", status: 401 };
	}
	return answerToOwner(knock);
};
