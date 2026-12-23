import { describe, expect, it } from "vite-plus/test";

import {
	canSend,
	firstSubmission,
	nextSubmission,
	surelyKept,
	withPending,
	type Submission,
	type SubmissionEvent,
} from "#/domain/submission.ts";

const after = (...events: readonly SubmissionEvent[]): Submission =>
	events.reduce(nextSubmission, firstSubmission(500));
const SPECTRUM = {
	total: 3,
	counts: [
		{ nm: 500, count: 1 },
		{ nm: 600, count: 2 },
	],
};

describe("submission", () => {
	it("starts with nothing sent and nothing unsure", () => {
		expect(firstSubmission(500)).toStrictEqual({
			pick: 500,
			sending: undefined,
			kept: undefined,
			isUnsure: false,
			problem: undefined,
		});
	});

	it("LIGHT-01 sends what the slider points at, and keeps it", () => {
		expect(after({ type: "send" })).toMatchObject({ sending: 500, kept: undefined });
		expect(after({ type: "send" }, { type: "kept" })).toStrictEqual({
			pick: 500,
			sending: undefined,
			kept: 500,
			isUnsure: false,
			problem: undefined,
		});
	});

	it("keeps what was sent, even if the slider has moved on", () => {
		const state = after({ type: "send" }, { type: "pick", nm: 510 }, { type: "kept" });
		expect(state).toMatchObject({ pick: 510, kept: 500 });
		expect(canSend(state)).toBe(true);
	});

	it("sends one request at a time, and nothing twice", () => {
		const sending = after({ type: "send" }, { type: "pick", nm: 510 });
		expect(canSend(sending)).toBe(false);
		expect(nextSubmission(sending, { type: "send" })).toBe(sending);
		const kept = after({ type: "send" }, { type: "kept" });
		expect(canSend(kept)).toBe(false);
		expect(nextSubmission(kept, { type: "send" })).toBe(kept);
	});

	it("LIGHT-07 says that it failed, and lets the visitor try again", () => {
		const failed = after({ type: "send" }, { type: "refused", problem: "failed" });
		expect(failed).toMatchObject({ sending: undefined, kept: undefined, problem: "failed" });
		expect(canSend(failed)).toBe(true);
		expect(nextSubmission(failed, { type: "send" }).problem).toBeUndefined();
		expect(nextSubmission(failed, { type: "pick", nm: 501 }).problem).toBeUndefined();
	});

	it("LIGHT-07 keeps the light from before when a change fails", () => {
		const state = after(
			{ type: "send" },
			{ type: "kept" },
			{ type: "pick", nm: 510 },
			{ type: "send" },
			{ type: "refused", problem: "busy" },
		);
		expect(state).toMatchObject({ kept: 500, problem: "busy" });
	});

	it("LIGHT-09 does not claim that the old light is kept when a change got no answer", () => {
		// Found by formal/submission.tla.ts: the server may have the new light already.
		const story: readonly SubmissionEvent[] = [
			{ type: "send" },
			{ type: "kept" },
			{ type: "pick", nm: 510 },
			{ type: "send" },
		];
		const back = { type: "pick", nm: 500 } as const;
		const lost = after(...story, { type: "refused", problem: "failed" }, back);
		expect(surelyKept(lost)).toBeUndefined();
		expect(canSend(lost)).toBe(true);
		const again = [{ type: "send" }, { type: "refused", problem: "busy" }] as const;
		expect(surelyKept(again.reduce(nextSubmission, lost))).toBeUndefined();
		const settled = [{ type: "send" }, { type: "kept" }] as const;
		expect(surelyKept(settled.reduce(nextSubmission, lost))).toBe(500);
		const refused = after(...story, { type: "refused", problem: "busy" }, back);
		expect(surelyKept(refused)).toBe(500);
		expect(canSend(refused)).toBe(false);
	});

	it("ignores an answer that nobody waits for", () => {
		const state = firstSubmission(500);
		expect(nextSubmission(state, { type: "kept" })).toBe(state);
		expect(nextSubmission(state, { type: "refused", problem: "failed" })).toBe(state);
	});
});

describe("the spectrum while sending", () => {
	it("LIGHT-07 is left alone unless something is on its way", () => {
		expect(withPending(SPECTRUM, firstSubmission(500))).toBe(SPECTRUM);
	});

	it("LIGHT-01 adds first light", () => {
		expect(withPending(SPECTRUM, after({ type: "send" }))).toStrictEqual({
			total: 4,
			counts: [
				{ nm: 500, count: 2 },
				{ nm: 600, count: 2 },
			],
		});
	});

	it("LIGHT-02 moves light left earlier, and drops what is empty", () => {
		const state = after(
			{ type: "send" },
			{ type: "kept" },
			{ type: "pick", nm: 510 },
			{ type: "send" },
		);
		expect(withPending(SPECTRUM, state)).toStrictEqual({
			total: 3,
			counts: [
				{ nm: 600, count: 2 },
				{ nm: 510, count: 1 },
			],
		});
	});

	it("never shows less than nothing", () => {
		const state: Submission = { pick: 1, sending: 1, kept: 2, isUnsure: false, problem: undefined };
		expect(withPending({ total: 0, counts: [] }, state).counts).toStrictEqual([
			{ nm: 1, count: 1 },
		]);
	});
});
