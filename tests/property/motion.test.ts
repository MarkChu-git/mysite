import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { describe, expect, it } from "vite-plus/test";

import { layout } from "#/domain/contributions.ts";
import { STRIDE, homeOf, makeGrains, type Field } from "#/scene/grains/motion.ts";

const FROM = "2024-12-30";
const GRAINS = layout({ from: FROM, total: 17, days: [3, 0, 5, 1, 8] });
const field = (width: number, height: number): Field => ({
	width,
	height,
	isTall: height > width,
	days: 366,
	rows: 2,
	reach: 4,
	box: { left: 20, top: 40, width: width - 40, height: height - 80 },
});
const AWAY = { x: 0, y: 0, isIn: false };
const at = (data: Float32Array, index: number) =>
	[data[index * STRIDE] ?? 0, data[index * STRIDE + 1] ?? 0] as const;
const furthest = (data: Float32Array, where: Field): number =>
	Math.max(
		...GRAINS.map((grain, index) => {
			const [x, y] = at(data, index);
			const [homeX, homeY] = homeOf(grain, where);
			return Math.hypot(x - homeX, y - homeY);
		}),
	);

const sizes = gen.tuple(gen.int({ min: 320, max: 2560 }), gen.int({ min: 320, max: 1600 }));

propTest(
	"GRAIN-02 every grain's place is inside the picture and later days come later",
	property(sizes, ([width, height]) => {
		const where = field(width, height);
		let last = { row: 0, along: -1 };
		for (const grain of GRAINS) {
			const [x, y] = homeOf(grain, where);
			expect(x > 20 && x < width - 20 && y > 40 && y < height - 40).toBe(true);
			const [along, across] = where.isTall ? [y, x] : [x, y];
			// Every year keeps to its own line, and a new one starts at the beginning.
			const [start, size] = where.isTall ? [20, width - 40] : [40, height - 80];
			expect(Math.floor(((across - start) / size) * 2)).toBe(grain.row);
			expect(grain.row > last.row || along >= last.along).toBe(true);
			last = { row: grain.row, along };
		}
	}),
);

propTest(
	"GRAIN-04 scattered at the start, and exactly in place at the end",
	property(sizes, gen.int({ min: 0, max: 100 }), ([width, height], time) => {
		const where = field(width, height);
		const grains = makeGrains(GRAINS);
		grains.step(where, 0, AWAY, 1 / 60, time);
		expect(furthest(grains.data, where)).toBeGreaterThan(50);
		grains.step(where, 1, AWAY, 1 / 60, time);
		expect(furthest(grains.data, where)).toBeLessThan(0.01);
	}),
);

propTest(
	"GRAIN-05 a pointer pushes grains away, and they come back",
	property(
		gen.int({ min: 0, max: GRAINS.length - 1 }),
		gen.constantFrom(1 / 120, 1 / 60, 1 / 30),
		(which, frame) => {
			const where = field(1280, 720);
			const grains = makeGrains(GRAINS);
			const [x, y] = homeOf(GRAINS[which]!, where);
			for (let time = 0; time < 1; time += frame) {
				grains.step(where, 1, { x: x + 4, y, isIn: true }, frame, time);
			}
			expect(furthest(grains.data, where)).toBeGreaterThan(20);
			expect(furthest(grains.data, where)).toBeLessThan(200);
			for (let time = 0; time < 5; time += frame) {
				grains.step(where, 1, AWAY, frame, time);
			}
			expect(furthest(grains.data, where)).toBeLessThan(0.5);
		},
	),
);

describe("the colour of a grain", () => {
	it("STAGE-03 is white at rest and only takes colour when it is pushed", () => {
		const where = field(1280, 720);
		const grains = makeGrains(GRAINS);
		const spread = (): number =>
			Math.max(
				...GRAINS.map((_, index) => {
					const rgb = grains.data.slice(index * STRIDE + 4, index * STRIDE + 7);
					return Math.max(...rgb) - Math.min(...rgb);
				}),
			);
		grains.step(where, 1, AWAY, 1 / 60, 0);
		expect(spread()).toBeLessThan(0.03);
		const [x, y] = homeOf(GRAINS[0]!, where);
		for (let step = 0; step < 30; step += 1) {
			grains.step(where, 1, { x: x + 4, y, isIn: true }, 1 / 60, step / 60);
		}
		expect(spread()).toBeGreaterThan(0.4);
	});
});
