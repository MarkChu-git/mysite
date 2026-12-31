import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { expect } from "vite-plus/test";

import { answerTo, isKeeping, isSigning, OWNER, placeOf, type Knock } from "#/domain/gate.ts";

const maybe = gen.constantFrom(undefined, true, false);
const yes = gen.constantFrom(true, true, true, false);

const requests = gen.record({
	path: gen.constantFrom(
		"/api/auth/sign-in/social",
		"/api/auth/callback/github",
		"/api/auth/sign-out",
		"/api/auth/passkey/generate-authenticate-options",
		"/api/auth/passkey/verify-authentication",
		"/api/auth/passkey/list-user-passkeys",
		"/api/auth/passkey/delete-passkey",
		"/api/auth/get-session",
		"/api/admin/me",
		"/api/admin/traffic",
	),
	method: gen.constantFrom("GET", "PUT", "POST", "DELETE", "HEAD"),
	fetchSite: gen.constantFrom(undefined, "same-origin", "same-origin", "cross-site", "none"),
	accounts: gen.array(gen.constantFrom(OWNER, "7", ""), { maxLength: 3 }),
	isHome: yes,
	isSetUp: yes,
	hasSession: yes,
	isKnown: yes,
	isWithinLimit: maybe,
	isSmall: maybe,
});

/**
 * The same promises as in `formal/proofs/gate.dfy`, but of the code itself and not of its
 * translation.
 */
propTest(
	"ADMIN-40 ADMIN-43 ADMIN-45 ADMIN-46 ADMIN-47 whatever passes the door has every right to",
	property(requests, ({ path, accounts, hasSession, isKnown, ...facts }) => {
		const who = isKnown ? { hasSession, accounts } : undefined;
		const knock: Knock = { ...facts, place: placeOf(path), who };
		const { type } = answerTo(knock);
		if (type !== "refuse") {
			expect(knock.isHome && knock.isSetUp).toBe(true);
		}
		if (type === "handOver") {
			const isForOwner = isKeeping(knock.place, knock.method);
			expect(isSigning(knock.place, knock.method) || isForOwner).toBe(true);
			if (isForOwner) {
				expect(who?.hasSession === true && accounts.includes(OWNER)).toBe(true);
				expect(["same-origin", undefined]).toContain(knock.fetchSite);
			}
			expect(path.startsWith("/api/auth/") && !path.endsWith("get-session")).toBe(true);
			expect(knock).toMatchObject({ isWithinLimit: true, isSmall: true });
		}
		if (type === "read") {
			expect(path.startsWith("/api/admin/")).toBe(true);
			expect(who?.hasSession === true && accounts.includes(OWNER)).toBe(true);
			expect(["same-origin", undefined]).toContain(knock.fetchSite);
			expect(knock.method).toBe("GET");
		}
	}),
);

propTest(
	"ADMIN-46 the door asks at most three times, and never for what it knows",
	property(requests, ({ path, accounts, hasSession, ...facts }) => {
		/** All that the door asks for until it has made up its mind. */
		const questions = (knock: Knock): readonly string[] => {
			const { type } = answerTo(knock);
			switch (type) {
				case "count": {
					expect(knock.isWithinLimit).toBeUndefined();
					return [type, ...questions({ ...knock, isWithinLimit: facts.isWithinLimit ?? true })];
				}
				case "measure": {
					expect(knock.isSmall).toBeUndefined();
					return [type, ...questions({ ...knock, isSmall: facts.isSmall ?? true })];
				}
				case "identify": {
					expect(knock.who).toBeUndefined();
					return [type, ...questions({ ...knock, who: { hasSession, accounts } })];
				}
				default: {
					return [];
				}
			}
		};
		const unknown = { isWithinLimit: undefined, isSmall: undefined, who: undefined };
		const asked = questions({ ...facts, ...unknown, place: placeOf(path) });
		expect([
			"",
			"count",
			"count measure",
			"identify",
			"identify count",
			"identify count measure",
		]).toContain(asked.join(" "));
	}),
);
