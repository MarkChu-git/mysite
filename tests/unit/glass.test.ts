import { describe, expect, it } from "vite-plus/test";

import { GLASSES, move, nudge } from "#/domain/glass.ts";

describe("the order of the glass", () => {
	it("STAGE-12 moves one piece and keeps the others in order", () => {
		expect(move(GLASSES, "prism", 1)).toStrictEqual(["reeds", "prism", "lens"]);
		expect(move(GLASSES, "prism", 2)).toStrictEqual(["reeds", "lens", "prism"]);
		expect(move(GLASSES, "lens", -1)).toStrictEqual(["prism", "lens", "reeds"]);
	});

	it.each([
		["prism", -1],
		["prism", 3],
		["reeds", 0],
		["lens", 1],
	] as const)("STAGE-12 has no place for %s moved by %i", (glass, by) => {
		// The very same order, so that nothing is drawn or played again.
		expect(move(GLASSES, glass, by)).toBe(GLASSES);
	});

	it("STAGE-11 moves on when touched, and back from the end", () => {
		expect(nudge(GLASSES, "prism")).toStrictEqual(["reeds", "prism", "lens"]);
		expect(nudge(GLASSES, "reeds")).toStrictEqual(["prism", "lens", "reeds"]);
		expect(nudge(GLASSES, "lens")).toStrictEqual(["prism", "lens", "reeds"]);
	});
});
