import { describe, expect, it } from "vite-plus/test";

import {
	activeDays,
	closestDay,
	dateAt,
	layout,
	MONTHS,
	summarise,
	trim,
	validate,
	weeks,
	yearsOf,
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
		expect(layout({ from: "2026-01-01", total: 6, days: [1, 0, 5] })).toStrictEqual([
			{ row: 0, day: 0, offset: 0 },
			{ row: 0, day: 2, offset: 0 },
			{ row: 0, day: 2, offset: 1 },
			{ row: 0, day: 2, offset: -1 },
			{ row: 0, day: 2, offset: 2 },
			{ row: 0, day: 2, offset: -2 },
		]);
	});

	it("GRAIN-09 starts a new line each January", () => {
		const history = { from: "2025-12-31", total: 2, days: [1, 1] };
		expect(layout(history)).toStrictEqual([
			{ row: 0, day: 365, offset: 0 },
			{ row: 1, day: 0, offset: 0 },
		]);
		expect(yearsOf(history)).toStrictEqual([2025, 2026]);
		expect(yearsOf({ from: "2025-12-31", total: 0, days: [] })).toStrictEqual([2025]);
	});

	it("GRAIN-09 has a date at the same place in every year", () => {
		const place = (from: string) => layout({ from, total: 1, days: [1] })[0]!.day;
		expect(place("2027-03-01")).toBe(60);
		expect(place("2028-03-01")).toBe(60);
		expect(place("2028-02-29")).toBe(59);
	});
});

describe("GRAIN-16 the day at a place on the lines", () => {
	const days = activeDays({ from: "2025-12-30", total: 9, days: [2, 0, 4, 0, 0, 3] });

	it("is one with something on it", () => {
		expect(days).toStrictEqual([
			{ date: "2025-12-30", count: 2, row: 0, day: 364 },
			{ date: "2026-01-01", count: 4, row: 1, day: 0 },
			{ date: "2026-01-04", count: 3, row: 1, day: 3 },
		]);
	});

	it.each([
		["on the day itself", 1, 3, 2],
		["next to it", 1, 1.4, 1],
		["on the line of another year", 0, 0, 0],
		["above the first line", -1, 200, 0],
		["under the last line", 2, 366, 2],
	])("is the closest one on its line: %s", (_, row, day, expected) => {
		expect(closestDay(days, { row, day })).toBe(expected);
	});

	it("is nothing where there are no days", () => {
		expect(closestDay([], { row: 0, day: 0 })).toBeUndefined();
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
	it("GRAIN-07 have their places on a line", () => {
		expect(MONTHS).toHaveLength(12);
		expect(MONTHS[0]).toStrictEqual({ date: "2000-01-01", day: 0 });
		expect(MONTHS[2]).toStrictEqual({ date: "2000-03-01", day: 60 });
		expect(MONTHS.at(-1)).toStrictEqual({ date: "2000-12-01", day: 335 });
	});
});

describe("the beginning", () => {
	it("is the first day with something on it", () => {
		expect(trim({ from: "2025-12-30", total: 3, days: [0, 0, 1, 0, 2] })).toStrictEqual({
			from: "2026-01-01",
			total: 3,
			days: [1, 0, 2],
		});
	});

	it("stays where it is when there is nothing", () => {
		const nothing = { from: "2026-01-01", total: 0, days: [0, 0] };
		expect(trim(nothing)).toStrictEqual(nothing);
	});
});

describe("validation", () => {
	it("accepts the data that is published", () => {
		expect(validate(data)).toBe(data);
	});

	it.each([
		["a total that disagrees", { total: 7 }, "The days add up to 6, but the total says 7"],
		["no days", { days: [] }, "There are no days"],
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

	it("SUM-05 goes back a year, and ends today", () => {
		const latest = weeks({
			from: "2024-01-01",
			total: 0,
			days: Array.from({ length: 1000 }, () => 1),
		});
		expect(latest).toHaveLength(53);
		expect(latest[0]).toStrictEqual({ date: dateAt("2024-01-01", 629), count: 7 });
		expect(latest.at(-1)!.count).toBe(7);
	});
});
