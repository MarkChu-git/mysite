import { describe, expect, it } from "vite-plus/test";

import {
	dateAt,
	layout,
	monthStarts,
	summarise,
	validate,
	weeks,
	type Contributions,
} from "#/domain/contributions.ts";
import data from "#data/contributions.json";

const year = (change: Partial<Contributions> = {}): Contributions => ({
	from: "2025-12-21",
	total: 6,
	days: [0, 1, 2, 0, 3, ...Array.from({ length: 360 }, () => 0)],
	...change,
});

describe("layout", () => {
	it("GRAIN-01 GRAIN-02 stacks each day outwards from the middle", () => {
		expect(layout([1, 0, 5])).toStrictEqual([
			{ day: 0, offset: 0 },
			{ day: 2, offset: 0 },
			{ day: 2, offset: 1 },
			{ day: 2, offset: -1 },
			{ day: 2, offset: 2 },
			{ day: 2, offset: -2 },
		]);
	});
});

describe("summary", () => {
	it("GRAIN-07 counts active days and the busiest day", () => {
		expect(summarise(year())).toStrictEqual({
			total: 6,
			activeDays: 3,
			busiest: { date: "2025-12-25", count: 3 },
			from: "2025-12-21",
			to: "2026-12-20",
		});
	});

	it("names the first of two equally busy days", () => {
		expect(summarise(year({ total: 4, days: [2, 2] })).busiest.date).toBe("2025-12-21");
	});

	it("copes with nothing", () => {
		expect(summarise({ from: "2026-01-01", total: 0, days: [] }).busiest.count).toBe(0);
	});

	it("counts days across a leap day", () => {
		expect(dateAt("2028-02-28", 1)).toBe("2028-02-29");
		expect(dateAt("2028-02-28", 2)).toBe("2028-03-01");
	});
});

describe("months", () => {
	it("GRAIN-07 finds the first day of every month that starts within the year", () => {
		const months = monthStarts(year());
		expect(months).toHaveLength(12);
		expect(months[0]).toStrictEqual({ date: "2026-01-01", day: 11 });
		expect(months.at(-1)).toStrictEqual({ date: "2026-12-01", day: 345 });
	});
});

describe("validation", () => {
	it("accepts the data that is published", () => {
		expect(validate(data)).toBe(data);
	});

	it.each([365, 372])("accepts %i days", (length) => {
		const days = Array.from({ length }, () => 1);
		expect(validate(year({ total: length, days })).days).toHaveLength(length);
	});

	it.each([
		["a total that disagrees", { total: 7 }, "The days add up to 6, but the total says 7"],
		["too few days", { days: Array.from({ length: 364 }, () => 0) }, "got 364"],
		["too many days", { days: Array.from({ length: 373 }, () => 0) }, "got 373"],
		["half a contribution", { days: [0.5, ...year().days.slice(1)] }, "whole number"],
		["a negative day", { days: [-1, 7, ...year().days.slice(2)] }, "whole number"],
		["a date in another form", { from: "21/12/2025" }, "Not a date: 21/12/2025"],
		["a date with a time", { from: "2025-12-21T00:00" }, "Not a date"],
		["a date with something before it", { from: "x2025-12-21" }, "Not a date"],
		["a day that does not exist", { from: "2025-13-41" }, "Not a date"],
	])("GRAIN-03 rejects %s", (_case, change, message) => {
		expect(() => validate(year(change))).toThrow(message);
	});
});

describe("weeks", () => {
	it("SUM-05 adds up seven days at a time, and names each by its first", () => {
		expect(
			weeks({ from: "2026-02-26", total: 0, days: [1, 0, 0, 0, 0, 0, 2, 4, 1] }),
		).toStrictEqual([
			{ date: "2026-02-26", count: 3 },
			{ date: "2026-03-05", count: 5 },
		]);
	});
});
