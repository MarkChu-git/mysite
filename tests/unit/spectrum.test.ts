import { describe, expect, it } from "vite-plus/test";

import {
	BIN_COUNT,
	NM_MAX,
	NM_MIN,
	binOf,
	clampWavelength,
	isWavelength,
	toBins,
	toCss,
	toRgb,
	toXyz,
} from "#/domain/spectrum.ts";

describe("wavelengths", () => {
	it("LIGHT-03 are whole numbers in the visible range", () => {
		for (const good of [NM_MIN, 589, NM_MAX]) {
			expect(isWavelength(good), String(good)).toBe(true);
		}
		for (const bad of [NM_MIN - 1, NM_MAX + 1, 500.5, "589", undefined, Number.NaN, Infinity]) {
			expect(isWavelength(bad), String(bad)).toBe(false);
		}
	});

	it("are brought into range", () => {
		expect([0, 500.5, 9000, Number.NaN].map(clampWavelength)).toStrictEqual([380, 501, 700, 380]);
	});
});

describe("bins", () => {
	it("hold five nanometres each, and the last one six", () => {
		expect(BIN_COUNT).toBe(64);
		expect([380, 384, 385, 694, 695, 700].map(binOf)).toStrictEqual([0, 0, 1, 62, 63, 63]);
	});

	it("add up everything that falls into them", () => {
		const bins = toBins([
			{ nm: 380, count: 2 },
			{ nm: 384, count: 3 },
			{ nm: 700, count: 4 },
		]);
		expect([bins[0], bins[1], bins[63], bins.length]).toStrictEqual([5, 0, 4, 64]);
	});
});

describe("colour", () => {
	// The published CIE 1931 2-degree observer.
	it.each([
		[450, 0.3362, 0.038, 1.7721],
		[500, 0.0049, 0.323, 0.272],
		[555, 0.5121, 1, 0.0057],
		[600, 1.0622, 0.631, 0.0008],
		[650, 0.2835, 0.107, 0],
	])("matches the standard observer at %i nm", (nm, x, y, z) => {
		const got = toXyz(nm);
		for (const [index, want] of [x, y, z].entries()) {
			expect(Math.abs((got[index] ?? 0) - want)).toBeLessThan(0.05);
		}
	});

	// Worked out from the published table and the sRGB matrix, apart from this code.
	it.each([
		[450, 0.406, 0, 1],
		[490, 0, 0.956, 1],
		[530, 0, 1, 0.508],
		[580, 1, 0.719, 0],
		[620, 1, 0, 0.179],
	])("STAGE-03 shows %i nm as a screen can", (nm, r, g, b) => {
		const got = toRgb(nm);
		for (const [index, want] of [r, g, b].entries()) {
			expect(Math.abs((got[index] ?? 0) - want)).toBeLessThan(0.03);
		}
	});

	it("goes from violet through green to red", () => {
		const strongest = (nm: number) => {
			const rgb = toRgb(nm);
			return rgb.indexOf(Math.max(...rgb));
		};
		expect([430, 470, 530, 620, 690].map(strongest)).toStrictEqual([2, 2, 1, 0, 0]);
	});

	it("is written as CSS", () => {
		expect(toCss(620)).toMatch(/^rgb\(255 \d+ \d+\)$/u);
	});
});
