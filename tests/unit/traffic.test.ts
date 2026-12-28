/** ADMIN-03: how the rows of Cloudflare become visitors and points in time. */
import { describe, expect, it } from "vite-plus/test";

import { pointsOf, visitorsOf, type HourRow, type VisitorRow } from "#/domain/admin.ts";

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
const hour = (clientIP: string, datetimeHour: string): HourRow => ({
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

	it("shows the hours and days in which nothing happened", () => {
		const from = new Date("2026-12-27T22:30:00Z");
		const to = new Date("2026-12-28T00:10:00Z");
		const busy = new Map([["2026-12-27T23:00:00Z", 4]]);
		expect(pointsOf(from, to, true, busy, new Map())).toStrictEqual([
			{ at: "2026-12-27T22:00:00Z", requests: 0, views: 0 },
			{ at: "2026-12-27T23:00:00Z", requests: 4, views: 0 },
			{ at: "2026-12-28T00:00:00Z", requests: 0, views: 0 },
		]);
		expect(pointsOf(from, to, false, new Map(), new Map([["2026-12-28", 2]]))).toStrictEqual([
			{ at: "2026-12-27", requests: 0, views: 0 },
			{ at: "2026-12-28", requests: 0, views: 2 },
		]);
	});
});
