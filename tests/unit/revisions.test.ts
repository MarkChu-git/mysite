import { describe, expect, it } from "vite-plus/test";

import {
	canSave,
	firstDraft,
	isFresh,
	mayFollow,
	nextDraft,
	nextShown,
	type Draft,
	type DraftEvent,
} from "#/domain/revisions.ts";

const after = (...events: readonly DraftEvent[]): Draft => {
	let draft = firstDraft(3);
	for (const event of events) {
		draft = nextDraft(draft, event);
	}
	return draft;
};

describe("ADMIN-33 one editor", () => {
	it("only the next revision may follow", () => {
		expect([2, 3, 4].map((from) => mayFollow(3, from))).toStrictEqual([false, true, false]);
	});

	it("saves one thing at a time", () => {
		expect(canSave(firstDraft(3))).toBe(true);
		expect(canSave(after({ type: "sent" }))).toBe(false);
		expect(after({ type: "sent" }, { type: "sent" })).toStrictEqual(after({ type: "sent" }));
		expect(after({ type: "sent" }, { type: "opened", revision: 9 }).from).toBe(3);
	});

	it("goes on from what it saved", () => {
		expect(after({ type: "sent" }, { type: "saved", revision: 4 })).toStrictEqual(firstDraft(4));
	});

	it("waits until its owner has looked at a later revision", () => {
		const refused = { type: "refused", revision: 5, isSame: false } as const;
		const draft = after({ type: "sent" }, refused);
		expect(draft).toStrictEqual({ from: 3, isSending: false, newer: 5 });
		expect(canSave(draft)).toBe(false);
		expect(nextDraft(draft, { type: "insisted" })).toStrictEqual(firstDraft(5));
		expect(nextDraft(draft, { type: "opened", revision: 6 })).toStrictEqual(firstDraft(6));
	});

	it("knows its own save when the answer was lost", () => {
		expect(
			after(
				{ type: "sent" },
				{ type: "failed" },
				{ type: "sent" },
				{ type: "refused", revision: 4, isSame: true },
			),
		).toStrictEqual(firstDraft(4));
	});

	it("does not listen to answers that it did not ask for", () => {
		for (const event of [
			{ type: "saved", revision: 9 },
			{ type: "refused", revision: 9, isSame: false },
			{ type: "insisted" },
			{ type: "failed" },
		] as const) {
			expect(after(event)).toStrictEqual(firstDraft(3));
		}
	});
});

describe("ADMIN-34 what visitors are shown", () => {
	const shown = nextShown({ revision: 0, until: 0 }, 2, 1000);

	it("is looked up again after a minute, counted from the question", () => {
		expect(shown).toStrictEqual({ revision: 2, until: 61_000 });
		expect(isFresh(shown, 60_999)).toBe(true);
		expect(isFresh(shown, 61_000)).toBe(false);
	});

	it("never goes back to an older revision", () => {
		expect(nextShown(shown, 1, 5000)).toBe(shown);
		expect(nextShown(shown, 2, 5000).until).toBe(65_000);
	});
});
