import { type Gen, gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { expect } from "vite-plus/test";

import { dateAt, layout, summarise, weeks } from "#/domain/contributions.ts";
import { GLASSES, move, nudge, type Order } from "#/domain/glass.ts";
import { NM_MAX, NM_MIN, binOf, toBins, toRgb, clampWavelength } from "#/domain/spectrum.ts";
import {
	canSend,
	firstSubmission,
	nextSubmission,
	withPending,
	type SubmissionEvent,
} from "#/domain/submission.ts";

const orders: Gen<Order> = gen
	.uniqueArray(gen.constantFrom(...GLASSES), { minLength: 3, maxLength: 3 })
	.map((order) => order);
const nms = gen.int({ min: NM_MIN, max: NM_MAX });

propTest(
	"STAGE-12 moving a glass there and back changes nothing, and leaves the others as they were",
	property(
		orders,
		gen.constantFrom(...GLASSES),
		gen.int({ min: -3, max: 3 }),
		(start, glass, by) => {
			const moved = move(start, glass, by);
			expect([...moved].toSorted()).toStrictEqual([...GLASSES].toSorted());
			if (moved !== start) {
				expect(moved.indexOf(glass)).toBe(start.indexOf(glass) + by);
				expect(move(moved, glass, -by)).toStrictEqual(start);
				const others = (order: Order) => order.filter((name) => name !== glass);
				expect(others(moved)).toStrictEqual(others(start));
			}
		},
	),
);

propTest(
	"STAGE-11 a touch always trades places with a neighbour",
	property(orders, gen.constantFrom(...GLASSES), (start, glass) => {
		const moved = nudge(start, glass);
		expect(Math.abs(moved.indexOf(glass) - start.indexOf(glass))).toBe(1);
		expect(start.filter((name, place) => moved[place] === name)).toHaveLength(1);
	}),
);

propTest(
	"SUM-05 the weeks hold every day once",
	property(gen.array(gen.int({ min: 0, max: 30 }), { maxLength: 60 }), (days) => {
		const all = weeks({ from: "2026-01-01", total: 0, days });
		expect(all).toHaveLength(Math.ceil(days.length / 7));
		expect(all.reduce((sum, { count }) => sum + count, 0)).toBe(days.reduce((a, b) => a + b, 0));
	}),
);

propTest(
	"GRAIN-01 GRAIN-02 one grain per contribution, in its own day and its own place",
	property(gen.array(gen.int({ min: 0, max: 30 }), { maxLength: 60 }), (days) => {
		const from = "2023-12-20";
		const grains = layout({ from, total: 0, days });
		expect(grains).toHaveLength(days.reduce((a, b) => a + b, 0));
		expect(new Set(grains.map(({ row, day, offset }) => `${row}:${day}:${offset}`)).size).toBe(
			grains.length,
		);
		for (const [index, count] of days.entries()) {
			const date = dateAt(from, index);
			const row = Number(date.slice(0, 4)) - 2023;
			const day = (Date.parse(`2000${date.slice(4)}`) - Date.UTC(2000, 0, 1)) / 86_400_000;
			const offsets = grains
				.filter((grain) => grain.row === row && grain.day === day)
				.map(({ offset }) => offset);
			expect(offsets).toHaveLength(count);
			// Both sides of the middle line stay level.
			const reach = Math.max(0, ...offsets) + Math.min(0, ...offsets);
			expect(reach === 0 || reach === 1).toBe(true);
		}
	}),
);

propTest(
	"GRAIN-07 the summary agrees with the days",
	property(gen.array(gen.int({ min: 0, max: 4 }), { minLength: 1, maxLength: 40 }), (days) => {
		const from = "2026-01-01";
		const total = days.reduce((a, b) => a + b, 0);
		const { activeDays, busiest } = summarise({ from, total, days });
		expect(activeDays).toBe(days.filter((count) => count > 0).length);
		expect(busiest.count).toBe(Math.max(...days));
	}),
);

propTest(
	"every wavelength has a bin and a colour a screen can show",
	property(nms, (nm) => {
		expect(binOf(nm)).toBeGreaterThanOrEqual(0);
		expect(binOf(nm)).toBeLessThan(64);
		const rgb = toRgb(nm);
		expect(Math.max(...rgb)).toBeCloseTo(1);
		expect(Math.min(...rgb)).toBeGreaterThanOrEqual(0);
	}),
);

propTest(
	"any number becomes a wavelength",
	property(gen.float64(), (value) => {
		const nm = clampWavelength(value);
		expect(Number.isInteger(nm) && nm >= NM_MIN && nm <= NM_MAX).toBe(true);
	}),
);

propTest(
	"bins lose no light",
	property(
		gen.array(gen.record({ nm: nms, count: gen.int({ min: 0, max: 9 }) }), { maxLength: 20 }),
		(counts) => {
			expect(toBins(counts).reduce((a, b) => a + b, 0)).toBe(
				counts.reduce((sum, { count }) => sum + count, 0),
			);
		},
	),
);

const events = gen.oneOf(
	gen.int({ min: 380, max: 384 }).map((nm): SubmissionEvent => ({ type: "pick", nm })),
	gen.constantFrom<SubmissionEvent>(
		{ type: "send" },
		{ type: "kept" },
		{ type: "refused", problem: "busy" },
		{ type: "refused", problem: "failed" },
	),
);

propTest(
	"LIGHT-07 whatever happens, the page claims only what the server confirmed",
	property(gen.array(events, { maxLength: 20 }), (story) => {
		let state = firstSubmission(380);
		const confirmed = new Set<number | undefined>([undefined]);
		for (const event of story) {
			const before = state;
			state = nextSubmission(state, event);
			if (event.type === "kept") {
				confirmed.add(before.sending);
			}
			expect(confirmed.has(state.kept)).toBe(true);
			expect(canSend(state) && state.sending !== undefined).toBe(false);
			if (event.type === "refused") {
				expect(state.kept).toBe(before.kept);
			}
		}
	}),
);

propTest(
	"LIGHT-07 the spectrum shown while sending always adds up",
	property(
		gen.uniqueArray(gen.int({ min: 380, max: 384 }), { maxLength: 5 }),
		gen.array(events, { maxLength: 12 }),
		(lit, story) => {
			const state = story.reduce(nextSubmission, firstSubmission(380));
			const kept = state.kept === undefined ? [] : [state.kept];
			const counts = [...new Set([...lit, ...kept])].map((nm) => ({ nm, count: 1 }));
			const shown = withPending({ total: counts.length, counts }, state);
			expect(shown.counts.reduce((sum, { count }) => sum + count, 0)).toBe(shown.total);
			expect(shown.counts.every(({ count }) => count > 0)).toBe(true);
		},
	),
);
