import { describe, expect, it } from "vite-plus/test";

import { layout } from "#/domain/contributions.ts";
import { STRIDE, homeOf, makeGrains, type Field } from "#/scene/grains/motion.ts";

const GRAINS = layout({ from: "2026-01-01", total: 6, days: [2, 0, 1, 3] });
const field = (width: number, height: number): Field => ({
	width,
	height,
	isTall: height > width,
	days: 4,
	rows: 1,
	reach: 1,
	box: { left: 20, top: 40, width: width - 40, height: height - 80 },
});
const DESKTOP = field(1280, 720);
const PHONE = field(400, 800);
const AWAY = { x: 0, y: 0, isIn: false };

const rows = (data: Float32Array): readonly string[] =>
	GRAINS.map((_, index) =>
		[...data.slice(index * STRIDE, (index + 1) * STRIDE)]
			.map((value) => (Math.round(value * 100) / 100 + 0).toFixed(2))
			.join(" "),
	);

/** The movement that was looked at and approved. A change here has to be looked at again. */
describe("the movement", () => {
	it.each([
		["GRAIN-04 noise", 0],
		["GRAIN-04 on its way", 0.35],
		["GRAIN-04 nearly there", 0.7],
	])("%s", (_case, order) => {
		const grains = makeGrains(GRAINS);
		grains.step(DESKTOP, order, AWAY, 1 / 60, 3);
		expect(rows(grains.data)).toMatchSnapshot("desktop");
		grains.step(PHONE, order, AWAY, 1 / 60, 3);
		expect(rows(grains.data)).toMatchSnapshot("phone");
	});

	it("GRAIN-05 a push, and the way back", () => {
		const grains = makeGrains(GRAINS);
		const [x, y] = homeOf(GRAINS[4]!, DESKTOP);
		const pointer = { x: x + 30, y: y - 40, isIn: true };
		for (let frame = 0; frame < 6; frame += 1) {
			grains.step(DESKTOP, 0.9, pointer, 1 / 60, frame / 60);
		}
		expect(rows(grains.data)).toMatchSnapshot("pushed");
		for (let frame = 6; frame < 20; frame += 1) {
			grains.step(DESKTOP, 0.9, { ...pointer, isIn: false }, 1 / 60, frame / 60);
		}
		expect(rows(grains.data)).toMatchSnapshot("coming back");
	});

	it("STAGE-03 bends light straight up into green", () => {
		const grains = makeGrains(GRAINS);
		const [x, y] = homeOf(GRAINS[0]!, DESKTOP);
		for (let frame = 0; frame < 8; frame += 1) {
			grains.step(DESKTOP, 1, { x, y: y + 5, isIn: true }, 1 / 60, 0);
		}
		const [red = 0, green = 0, blue = 0] = grains.data.slice(4, 7);
		expect(green).toBeGreaterThan(1.3);
		expect(green).toBeGreaterThan(Math.max(red, blue) * 1.3);
	});

	it("puts a day at its place across and a grain at its place up", () => {
		expect(homeOf({ row: 0, day: 0, offset: 0 }, DESKTOP)).toStrictEqual([175, 360]);
		expect(homeOf({ row: 0, day: 3, offset: 1 }, DESKTOP)[0]).toBe(1105);
		expect(homeOf({ row: 0, day: 3, offset: 1 }, DESKTOP)[1]).toBeCloseTo(146.67, 1);
		expect(homeOf({ row: 0, day: 0, offset: 0 }, PHONE)).toStrictEqual([200, 130]);
		expect(homeOf({ row: 0, day: 3, offset: 1 }, PHONE)[0]).toBeCloseTo(320, 5);
		expect(homeOf({ row: 0, day: 3, offset: 1 }, PHONE)[1]).toBe(670);
	});

	it("GRAIN-09 puts every year on a line of its own", () => {
		const two = (where: Field) => ({ ...where, rows: 2 });
		expect(homeOf({ row: 0, day: 0, offset: 0 }, two(DESKTOP))).toStrictEqual([175, 200]);
		expect(homeOf({ row: 1, day: 0, offset: 0 }, two(DESKTOP))).toStrictEqual([175, 520]);
		expect(homeOf({ row: 1, day: 0, offset: 0 }, two(PHONE))).toStrictEqual([290, 130]);
	});
});
