import { describe, expect, it } from "vite-plus/test";

import { COLOURS, colourOf, drawLight } from "#/domain/colours.ts";

describe("the names of colours", () => {
	it.each([
		[380, "violet"],
		[434, "violet"],
		[435, "blue"],
		[485, "cyan"],
		[505, "green"],
		[565, "yellow"],
		[590, "orange"],
		[619, "orange"],
		[620, "red"],
		[700, "red"],
	] as const)("%i nm is %s", (nm, name) => {
		expect(colourOf(nm)).toBe(name);
		expect(COLOURS).toContain(name);
	});
});

describe("SHELL-16 the light of one visitor", () => {
	const counts = [
		{ nm: 450, count: 1 },
		{ nm: 610, count: 3 },
	];

	it("is drawn as often as it was left", () => {
		const drawn = [0, 0.24, 0.25, 0.5, 0.99].map((chance) => drawLight(counts, chance));
		expect(drawn).toStrictEqual([450, 450, 610, 610, 610]);
	});

	it("is nobody's before the first visit", () => {
		expect(drawLight([], 0.5)).toBeUndefined();
		expect(drawLight([{ nm: 450, count: 0 }], 0)).toBeUndefined();
	});
});
