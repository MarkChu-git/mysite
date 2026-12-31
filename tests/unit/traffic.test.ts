/** ADMIN-03: how the rows of Cloudflare become visitors and points in time. */
import { describe, expect, it } from "vite-plus/test";

import { crowdOf, momentsOf, visitorsOf, type HourRow, type VisitorRow } from "#/domain/admin.ts";

const row = (clientIP: string, count: number, userAgentBrowser: string): VisitorRow => ({
	count,
	sum: { visits: 1 },
	dimensions: {
		clientIP,
		clientCountryName: "AU",
		clientDeviceType: "desktop",
		userAgentBrowser,
		userAgentOS: "MacOSX",
		verifiedBotCategory: "",
	},
});
const hour = (clientIP: string, datetimeHour: string, count = 1): HourRow => ({
	count,
	dimensions: { clientIP, datetimeHour },
});

describe("ADMIN-03 visitors", () => {
	it("gives each address one line, described by what it used most", () => {
		const visitors = visitorsOf(
			[row("::1", 2, "Safari"), row("::1", 5, "Chrome"), row("::2", 9, "Curl"), row("::3", 1, "")],
			[
				hour("::1", "2026-12-28T10:00:00Z"),
				hour("::1", "2026-12-28T12:00:00Z"),
				hour("::1", "2026-12-28T09:00:00Z"),
				hour("::2", "2026-12-28T12:00:00Z"),
			],
			new Date("2026-12-27T13:00:00Z"),
			new Date("2026-12-28T12:59:00Z"),
		);
		expect(visitors.map(({ ip, requests, browser }) => [ip, requests, browser])).toStrictEqual([
			["::2", 9, "Curl"],
			["::1", 7, "Chrome"],
			["::3", 1, ""],
		]);
		expect(visitors[1]).toMatchObject({
			visits: 2,
			first: "2026-12-28T09:00:00Z",
			last: "2026-12-28T12:00:00Z",
		});
		expect(visitors[2]).toMatchObject({ first: "", last: "" });
	});

	it("shows a visitor of the first hour, which begins before the time that is looked at", () => {
		const from = new Date("2026-12-27T22:30:00Z");
		const to = new Date("2026-12-28T22:29:00Z");
		const [visitor] = visitorsOf(
			[row("::1", 3, "Chrome")],
			[hour("::1", "2026-12-27T22:00:00Z"), hour("::1", "2026-12-28T22:00:00Z", 2)],
			from,
			to,
		);
		expect(visitor?.activity).toHaveLength(24);
		expect(visitor?.activity.at(0)).toBe(1);
		expect(visitor?.activity.at(-1)).toBe(2);
	});

	it("shows the hours and days in which nothing happened", () => {
		const from = new Date("2026-12-27T22:30:00Z");
		const to = new Date("2026-12-28T00:10:00Z");
		const hourly = momentsOf(from, to, true);
		const daily = momentsOf(from, to, false);
		expect(hourly).toStrictEqual([
			"2026-12-27T22:00:00Z",
			"2026-12-27T23:00:00Z",
			"2026-12-28T00:00:00Z",
		]);
		expect(daily).toStrictEqual(["2026-12-27", "2026-12-28"]);
		const hours = [hour("::1", "2026-12-27T23:00:00Z", 4), hour("::2", "2026-12-27T23:00:00Z")];
		const crowd = (moments: readonly string[], isHourly: boolean) =>
			moments.map((at) => crowdOf(hours, isHourly).get(at));
		expect(crowd(hourly, true)).toStrictEqual([undefined, 2, undefined]);
		expect(crowd(daily, false)).toStrictEqual([2, undefined]);
	});
});
