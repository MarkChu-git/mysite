import { describe, expect, it } from "vite-plus/test";

import {
	activeDays,
	closestDay,
	dateAt,
	latest,
	layout,
	monthsOf,
	SHOWN_DAYS,
	summarise,
	trim,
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
		expect(layout({ from: "2026-01-01", total: 6, days: [1, 0, 5] })).toStrictEqual([
			{ day: 0, offset: 0 },
			{ day: 2, offset: 0 },
			{ day: 2, offset: 1 },
			{ day: 2, offset: -1 },
			{ day: 2, offset: 2 },
			{ day: 2, offset: -2 },
		]);
	});
});

describe("GRAIN-09 the days that are shown", () => {
	it("are the last ones, and no more of them as time goes on", () => {
		const days = Array.from({ length: 800 }, (_, index) => index % 5);
		const today = latest({ from: "2024-10-20", total: 0, days });
		expect(today.days).toStrictEqual(days.slice(-SHOWN_DAYS));
		expect(today.from).toBe(dateAt("2024-10-20", 800 - SHOWN_DAYS));
		expect(() => validate(today)).not.toThrow();
		const tomorrow = latest({ from: "2024-10-20", total: 0, days: [...days, 9] });
		expect(tomorrow.days).toStrictEqual([...today.days.slice(1), 9]);
		expect(tomorrow.from).toBe(dateAt(today.from, 1));
	});

	it("end with today, also when there have been fewer", () => {
		const young = latest({ from: "2026-12-27", total: 3, days: [1, 2] });
		expect(young.days).toHaveLength(SHOWN_DAYS);
		expect(young.days.slice(-3)).toStrictEqual([0, 1, 2]);
		expect(young.total).toBe(3);
		expect(dateAt(young.from, SHOWN_DAYS - 1)).toBe("2026-12-28");
	});
});

describe("GRAIN-16 the day at a place on the line", () => {
	const days = activeDays({ from: "2025-12-30", total: 9, days: [2, 0, 4, 0, 0, 3] });

	it("is one with something on it", () => {
		expect(days).toStrictEqual([
			{ date: "2025-12-30", count: 2, day: 0 },
			{ date: "2026-01-01", count: 4, day: 2 },
			{ date: "2026-01-04", count: 3, day: 5 },
		]);
	});

	it.each([
		["on the day itself", 5, 2],
		["next to it", 2.9, 1],
		["the earlier of two that are as close", 1, 0],
		["before the first day", -4, 0],
		["after the last day", 90, 2],
	])("is the closest one: %s", (_, place, expected) => {
		expect(closestDay(days, place)).toBe(expected);
	});

	it("is nothing where there are no days", () => {
		expect(closestDay([], 0)).toBeUndefined();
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
	it("GRAIN-07 have their places on the line", () => {
		const days = Array.from({ length: 65 }, () => 0);
		expect(monthsOf({ from: "2027-12-31", total: 0, days })).toStrictEqual([
			{ date: "2028-01-01", day: 1 },
			{ date: "2028-02-01", day: 32 },
			{ date: "2028-03-01", day: 61 },
		]);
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
		const all = weeks({
			from: "2024-01-01",
			total: 0,
			days: Array.from({ length: 1000 }, () => 1),
		});
		expect(all).toHaveLength(53);
		expect(all[0]).toStrictEqual({ date: dateAt("2024-01-01", 629), count: 7 });
		expect(all.at(-1)!.count).toBe(7);
	});
});
