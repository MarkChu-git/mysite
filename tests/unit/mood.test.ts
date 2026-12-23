import { describe, expect, it } from "vite-plus/test";

import { think, type Facts, type Mood } from "#/domain/mood.ts";

const NOTHING: Facts = {
	isHeld: false,
	isUp: false,
	isThere: true,
	isStroked: false,
	seesPrey: false,
	isDone: false,
};
const MOODS: readonly Mood[] = ["rest", "notice", "go", "stalk", "leap", "held", "fall"];

describe("what a cat has in mind", () => {
	it.each(MOODS)("CAT-06 a hand can pick it up while it is in %s", (mood) => {
		expect(think(mood, { ...NOTHING, isHeld: true, isStroked: true, seesPrey: true })).toBe("held");
	});

	it.each([
		// CAT-03: the light has gone, and it follows after a while.
		["rest", { isThere: false }, "notice"],
		["notice", { isThere: false }, "notice"],
		["notice", { isThere: false, isDone: true }, "go"],
		["go", { isThere: false }, "go"],
		["go", {}, "rest"],
		["notice", {}, "rest"],
		["rest", {}, "rest"],
		// CAT-05: whoever is stroked stays.
		["rest", { isThere: false, isStroked: true }, "rest"],
		["go", { isThere: false, isStroked: true }, "rest"],
		["go", { isThere: false, isStroked: true, seesPrey: true }, "rest"],
		// CAT-07: first it crouches, then it leaps.
		["rest", { seesPrey: true }, "stalk"],
		["go", { seesPrey: true, isThere: false }, "stalk"],
		["stalk", { seesPrey: true }, "stalk"],
		["stalk", {}, "stalk"],
		["stalk", { isDone: true }, "leap"],
		["stalk", { isDone: true, isStroked: true }, "rest"],
		// CAT-06: it comes down before it does anything else.
		["held", { isUp: true }, "fall"],
		["held", {}, "fall"],
		["fall", { isUp: true, seesPrey: true, isStroked: true }, "fall"],
		["leap", { isUp: true, seesPrey: true, isStroked: true }, "leap"],
		["fall", {}, "rest"],
		["leap", {}, "rest"],
	] as const)("CAT-03 CAT-05 CAT-07 from %s with %j to %s", (mood, facts, next) => {
		expect(think(mood, { ...NOTHING, ...facts })).toBe(next);
	});
});
