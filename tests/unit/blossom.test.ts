import { describe, expect, it } from "vite-plus/test";

import { blossom } from "#/domain/blossom.ts";

describe("SUM-09 the flower", () => {
	const dots = blossom(1000);

	it("has its highest point in the middle and none outside its edge", () => {
		expect(dots).toHaveLength(1000);
		expect(dots[0]!.height).toBeGreaterThan(0.99);
		expect(dots.at(-1)!.height).toBeCloseTo(0, 2);
		for (const [index, { x, y, height }] of dots.entries()) {
			expect(Math.hypot(x, y)).toBeLessThanOrEqual(1);
			expect(height).toBeLessThan(dots[index - 1]?.height ?? 1);
		}
	});

	it("has five petals, with gaps between them", () => {
		/** How far the flower goes out in each of 100 directions. */
		const edge = Array.from({ length: 100 }, () => 0);
		for (const { x, y } of dots) {
			const at = Math.floor((Math.atan2(y, x) / (2 * Math.PI) + 1) * 100) % 100;
			edge[at] = Math.max(edge[at] ?? 0, Math.hypot(x, y));
		}
		const isPetal = edge.map((reach) => reach > 0.8);
		expect(isPetal.filter((is, at) => is && !isPetal.at(at - 1))).toHaveLength(5);
		expect(Math.min(...edge)).toBeLessThan(0.7);
	});

	it("turns by the golden angle from one dot to the next, as real ones do", () => {
		const [first, second] = blossom(1000).map(({ x, y }) => Math.atan2(y, x));
		const turn = (((second! - first!) * 180) / Math.PI + 360) % 360;
		expect(Math.min(turn, 360 - turn)).toBeCloseTo(137.5, 1);
	});

	it("keeps its dots apart, so that they are never in rows", () => {
		const middle = dots.slice(100, 300);
		const gaps = middle.map((dot) =>
			Math.min(
				...middle
					.filter((other) => other !== dot)
					.map(({ x, y }) => Math.hypot(x - dot.x, y - dot.y)),
			),
		);
		expect(Math.min(...gaps)).toBeGreaterThan(0.035);
		expect(Math.max(...gaps)).toBeLessThan(0.065);
	});

	it("has larger dots further out, and smaller ones when there are more", () => {
		expect(dots.at(-1)!.size).toBeGreaterThan(dots[0]!.size * 2);
		expect(blossom(250)[0]!.size).toBeCloseTo(dots[0]!.size * 2, 1);
	});
});
