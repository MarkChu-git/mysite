import { describe, expect, it } from "vite-plus/test";

import {
	answerTo,
	isHome,
	isKeeping,
	isOwner,
	isSigning,
	OWNER,
	placeOf,
	type Knock,
	type Place,
	type Who,
} from "#/domain/gate.ts";

const SITE = "https://markos.cat";
const ME: Who = { hasSession: true, accounts: [OWNER] };
/** The owner reads the statistics. */
const READING: Knock = {
	isHome: true,
	isSetUp: true,
	place: "figures",
	method: "GET",
	fetchSite: "same-origin",
	isWithinLimit: undefined,
	isSmall: undefined,
	who: ME,
};
/** Somebody begins to sign in, and all of it is in order. */
const SIGNING: Knock = {
	...READING,
	place: "start",
	method: "POST",
	isWithinLimit: true,
	isSmall: true,
	who: undefined,
};
const refuse = (status: number) => ({ type: "refuse", status });

describe("who is the owner", () => {
	it("ADMIN-42 is the one with this number, written in exactly this way", () => {
		expect(isOwner("182319871")).toBe(true);
		for (const other of ["", "7", "1823198710", " 182319871", "0182319871", "NaN"]) {
			expect(isOwner(other)).toBe(false);
		}
	});

	it("ADMIN-42 lets nobody in by mistake when a number arrives as a number", () => {
		// GitHub sends one, so `auth.ts` turns it into text first. Forgetting that shuts the door.
		expect(isOwner(182_319_871 as unknown as string)).toBe(false);
	});
});

describe("where a request was sent", () => {
	it.each([SITE, "http://localhost", "http://localhost:5173", "https://127.0.0.1:8787"])(
		"ADMIN-45 is at home at %s",
		(origin) => {
			expect(isHome(origin, SITE)).toBe(true);
		},
	);

	it.each([
		"http://markos.cat",
		"https://markos.cat:8443",
		"https://www.markos.cat",
		"https://blog.markos.cat",
		"https://mysite.someone.workers.dev",
		"https://localhost.evil.test",
		"https://evil.test/http://localhost",
		"https://notlocalhost",
		"http://localhost:",
		"http://localhost:80a",
		"http://127.0.0.10",
		"http://127x0.0.1",
		"http://127.0x0.1",
		"http://127.0.0x1",
		"ftp://localhost",
	])("ADMIN-45 is not at home at %s", (origin) => {
		expect(isHome(origin, SITE)).toBe(false);
	});

	it.each<[string, Place]>([
		["/api/auth/sign-in/social", "start"],
		["/api/auth/callback/github", "callback"],
		["/api/auth/sign-out", "leave"],
		["/api/auth/passkey/generate-authenticate-options", "challenge"],
		["/api/auth/passkey/verify-authentication", "proof"],
		["/api/auth/passkey/list-user-passkeys", "keys"],
		["/api/auth/passkey/generate-register-options", "keys"],
		["/api/auth/passkey/verify-registration", "keep"],
		["/api/auth/passkey/delete-passkey", "keep"],
		["/api/auth/passkey/update-passkey", "nowhere"],
		["/api/auth/passkey/", "nowhere"],
		["/api/auth/sign-out/", "nowhere"],
		["/api/auth/sign-in/social/more", "nowhere"],
		["/api/auth/callback/google", "nowhere"],
		["/api/auth/get-session", "nowhere"],
		["/api/auth/update-user", "nowhere"],
		["/api/auth/", "nowhere"],
		["/api/admin", "nowhere"],
		["/more/api/admin/me", "nowhere"],
		["/api/admin/me", "figures"],
		["/api/admin/", "figures"],
	])("ADMIN-45 %s leads to %s", (path, place) => {
		expect(placeOf(path)).toBe(place);
	});
});

describe("signing in and out", () => {
	const places: readonly Place[] = [
		"start",
		"callback",
		"leave",
		"challenge",
		"proof",
		"keys",
		"keep",
		"nowhere",
		"figures",
	];
	const methods = ["GET", "POST", "PUT", "DELETE", "HEAD", "get"];
	const all = places.flatMap((place) => methods.map((method) => [place, method] as const));

	it("ADMIN-45 needs five kinds of request, which are for everybody", () => {
		expect(all.filter((way) => isSigning(...way))).toStrictEqual([
			["start", "POST"],
			["callback", "GET"],
			["leave", "POST"],
			["challenge", "GET"],
			["proof", "POST"],
		]);
		expect(all.filter((way) => isKeeping(...way))).toStrictEqual([
			["keys", "GET"],
			["keep", "POST"],
		]);
		for (const [place, method] of all.filter(([name]) => name !== "figures")) {
			expect(answerTo({ ...SIGNING, place, method })).toStrictEqual(
				isSigning(place, method)
					? { type: "handOver" }
					: isKeeping(place, method)
						? { type: "identify" }
						: refuse(404),
			);
		}
	});

	it("ADMIN-46 counts first, then measures, and only then hands over", () => {
		const unknown = { ...SIGNING, isWithinLimit: undefined, isSmall: undefined };
		expect(answerTo(unknown)).toStrictEqual({ type: "count" });
		expect(answerTo({ ...unknown, isWithinLimit: false })).toStrictEqual(refuse(429));
		expect(answerTo({ ...unknown, isWithinLimit: true })).toStrictEqual({ type: "measure" });
		expect(answerTo({ ...SIGNING, isSmall: false })).toStrictEqual(refuse(413));
		expect(answerTo(SIGNING)).toStrictEqual({ type: "handOver" });
	});

	it("ADMIN-44 works from GitHub, which is another site", () => {
		const back = { ...SIGNING, place: "callback", method: "GET", fetchSite: "cross-site" } as const;
		expect(answerTo(back)).toStrictEqual({ type: "handOver" });
	});
});

describe("the owner's passkeys", () => {
	const ways = [
		{ ...SIGNING, place: "keys", method: "GET", who: ME },
		{ ...SIGNING, place: "keep", method: "POST", who: ME },
	] as const;

	it.each(ways)("ADMIN-47 the owner sees and changes them at $place", (knock) => {
		expect(answerTo(knock)).toStrictEqual({ type: "handOver" });
		expect(answerTo({ ...knock, fetchSite: undefined })).toStrictEqual({ type: "handOver" });
	});

	it.each(ways)("ADMIN-47 nobody else does at $place", (knock) => {
		for (const who of [
			{ hasSession: false, accounts: [OWNER] },
			{ hasSession: true, accounts: ["7"] },
		]) {
			expect(answerTo({ ...knock, who })).toStrictEqual(refuse(401));
		}
		const from = { ...knock, fetchSite: "cross-site", who: undefined };
		expect(answerTo(from)).toStrictEqual(refuse(403));
	});

	it.each(ways)("ADMIN-46 asks who it is, then counts, then measures at $place", (knock) => {
		const known = { ...knock, isWithinLimit: undefined, isSmall: undefined };
		expect(answerTo({ ...known, who: undefined })).toStrictEqual({ type: "identify" });
		expect(answerTo(known)).toStrictEqual({ type: "count" });
		expect(answerTo({ ...known, isWithinLimit: false })).toStrictEqual(refuse(429));
		expect(answerTo({ ...known, isWithinLimit: true })).toStrictEqual({ type: "measure" });
		expect(answerTo({ ...knock, isSmall: false })).toStrictEqual(refuse(413));
	});
});

describe("the door", () => {
	it("ADMIN-40 ADMIN-44 opens for the owner", () => {
		expect(answerTo(READING)).toStrictEqual({ type: "read" });
		expect(answerTo({ ...READING, fetchSite: undefined })).toStrictEqual({ type: "read" });
		const two = { hasSession: true, accounts: ["7", OWNER] };
		expect(answerTo({ ...READING, who: two })).toStrictEqual({ type: "read" });
	});

	it("ADMIN-40 asks who it is before it opens", () => {
		expect(answerTo({ ...READING, who: undefined })).toStrictEqual({ type: "identify" });
	});

	it.each<[string, Who]>([
		["ADMIN-41 a session that is over", { hasSession: false, accounts: [OWNER] }],
		["ADMIN-40 no session", { hasSession: false, accounts: [] }],
		["ADMIN-40 a user without an account", { hasSession: true, accounts: [] }],
		["ADMIN-40 another account", { hasSession: true, accounts: ["7"] }],
	])("stays shut for %s, and says nothing else", (_who, who) => {
		for (const knock of [READING, { ...READING, method: "DELETE" }]) {
			expect(answerTo({ ...knock, who })).toStrictEqual(refuse(401));
		}
	});

	it("ADMIN-01 stays shut until it is set up", () => {
		for (const knock of [READING, SIGNING, { ...READING, place: "nowhere" } as const]) {
			expect(answerTo({ ...knock, isSetUp: false })).toStrictEqual(refuse(503));
		}
	});

	it("ADMIN-45 does not exist under another name, set up or not", () => {
		for (const knock of [READING, SIGNING, { ...READING, isSetUp: false }]) {
			expect(answerTo({ ...knock, isHome: false })).toStrictEqual(refuse(404));
		}
	});

	it.each(["cross-site", "same-site", "none", ""])(
		"ADMIN-43 refuses what a browser calls %j, before it asks who it is",
		(fetchSite) => {
			expect(answerTo({ ...READING, fetchSite, who: undefined })).toStrictEqual(refuse(403));
		},
	);

	it("ADMIN-43 lets nobody change anything", () => {
		for (const method of ["PUT", "POST", "DELETE", "PATCH", "HEAD", "OPTIONS", "get"]) {
			expect(answerTo({ ...READING, method })).toStrictEqual(refuse(405));
		}
	});
});
