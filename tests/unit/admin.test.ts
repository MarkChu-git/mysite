import { describe, expect, it } from "vite-plus/test";

import {
	crawlersOf,
	crowdOf,
	isEngine,
	layersOf,
	momentsOf,
	robotOf,
	sharesOf,
	visitorsOf,
	type CrawlRow,
	type HourRow,
	type VisitorRow,
} from "#/domain/admin.ts";

const row = (clientIP: string, count: number, visits: number, browser = "Safari"): VisitorRow => ({
	count,
	sum: { visits },
	dimensions: {
		clientIP,
		clientCountryName: "AU",
		clientDeviceType: "mobile",
		userAgentBrowser: browser,
		userAgentOS: "iOS",
		verifiedBotCategory: "",
	},
});
const hour = (clientIP: string, datetimeHour: string, count = 1): HourRow => ({
	count,
	dimensions: { clientIP, datetimeHour },
});

/** A day in which each of the 24 parts is one hour. */
const FROM = new Date("2026-12-28T00:00:00Z");
const TO = new Date("2026-12-29T00:00:00Z");
/** Quiet, but in these parts. */
const active = (parts: Readonly<Record<number, number>>): readonly number[] =>
	Array.from({ length: 24 }, (_, index) => parts[index] ?? 0);

describe("the visitors", () => {
	it("ADMIN-03 are one line for each address, described by what it used most", () => {
		const rows = [row("a", 2, 1, "Chrome"), row("a", 5, 3)];
		const hours = [
			hour("a", "2026-12-28T02:00:00Z"),
			hour("a", "2026-12-28T04:00:00Z", 3),
			hour("a", "2026-12-28T01:00:00Z"),
			hour("a", "2026-12-28T03:00:00Z"),
		];
		expect(visitorsOf(rows, hours, FROM, TO)).toStrictEqual([
			{
				ip: "a",
				country: "AU",
				device: "mobile",
				browser: "Safari",
				system: "iOS",
				robot: "",
				requests: 7,
				visits: 4,
				first: "2026-12-28T01:00:00Z",
				last: "2026-12-28T04:00:00Z",
				activity: active({ 1: 1, 2: 1, 3: 1, 4: 3 }),
			},
		]);
	});

	it("ADMIN-03 come with the latest first, and then with the busiest", () => {
		// Its two rows are smaller than the one of the quiet visitor, but not together.
		const busy = [row("busy", 3, 1), row("busy", 2, 1, "Chrome")];
		const rows = [row("old", 9, 1), row("quiet", 4, 1), ...busy, row("unseen", 5, 1)];
		const hours = [
			["old", "01"],
			["quiet", "02"],
			["busy", "02"],
		].map(([ip = "", at]) => hour(ip, `2026-12-28T${at}:00:00Z`));
		const visitors = visitorsOf(rows, hours, FROM, TO);
		expect(visitors.map(({ ip }) => ip)).toStrictEqual(["busy", "quiet", "old", "unseen"]);
		expect(visitors.at(-1)).toMatchObject({ first: "", last: "", activity: active({}) });
	});

	it("ADMIN-03 show when they were active, in 24 parts", () => {
		const hours = [
			// It began before the time that is looked at.
			hour("a", "2026-12-27T23:00:00Z", 2),
			hour("a", "2026-12-28T00:00:00Z", 1),
			hour("b", "2026-12-28T12:00:00Z", 9),
			hour("a", "2026-12-28T12:00:00Z", 4),
			hour("a", "2026-12-28T12:00:00Z", 5),
			hour("a", "2026-12-28T23:00:00Z", 6),
			// The very end belongs to the last part.
			hour("a", "2026-12-29T00:00:00Z", 1),
		];
		const [visitor] = visitorsOf([row("a", 19, 1)], hours, FROM, TO);
		expect(visitor?.activity).toStrictEqual(active({ 0: 3, 12: 9, 23: 7 }));
	});

	it("ADMIN-03 put several hours into one part of a longer time", () => {
		const week = new Date("2027-01-04T00:00:00Z");
		const hours = ["06", "07", "13", "14"].map((at) => hour("a", `2026-12-28T${at}:00:00Z`));
		const [visitor] = visitorsOf([row("a", 4, 1)], hours, FROM, week);
		// Seven hours each.
		expect(visitor?.activity).toStrictEqual(active({ 0: 1, 1: 2, 2: 1 }));
	});
});

describe("shares", () => {
	it("ADMIN-03 add up what has the same name, the most frequent first", () => {
		const rows = [
			{ name: "AU", count: 1 },
			{ name: "CN", count: 5 },
			{ name: "AU", count: 3 },
		];
		expect(sharesOf(rows)).toStrictEqual([
			{ name: "CN", count: 5 },
			{ name: "AU", count: 4 },
		]);
		expect(sharesOf(rows, 1)).toStrictEqual([{ name: "CN", count: 5 }]);
	});

	it("ADMIN-03 are twelve unless somebody wants more", () => {
		const many = Array.from({ length: 20 }, (_, index) => ({ name: String(index), count: 1 }));
		expect(sharesOf(many)).toHaveLength(12);
		expect(sharesOf(many, 15)).toHaveLength(15);
	});
});

describe("moments", () => {
	it("ADMIN-03 are every hour, from the one that had already begun", () => {
		expect(
			momentsOf(new Date("2026-12-27T22:40:00Z"), new Date("2026-12-28T00:10:00Z"), true),
		).toStrictEqual(["2026-12-27T22:00:00Z", "2026-12-27T23:00:00Z", "2026-12-28T00:00:00Z"]);
	});

	it("ADMIN-03 are every day, with the first and the last", () => {
		expect(
			momentsOf(new Date("2026-12-26T12:00:00Z"), new Date("2026-12-28T00:00:00Z"), false),
		).toStrictEqual(["2026-12-26", "2026-12-27", "2026-12-28"]);
	});

	it("ADMIN-03 are one when all of it is within the same hour", () => {
		const at = new Date("2026-12-28T10:00:00Z");
		expect(momentsOf(at, at, true)).toStrictEqual(["2026-12-28T10:00:00Z"]);
	});
});

describe("the crowd", () => {
	const hours = [
		hour("a", "2026-12-27T10:00:00Z", 9),
		hour("b", "2026-12-27T10:00:00Z"),
		hour("a", "2026-12-27T11:00:00Z"),
		hour("a", "2026-12-28T10:00:00Z"),
	];

	it("ADMIN-03 counts addresses and not requests", () => {
		expect([...crowdOf(hours, true)]).toStrictEqual([
			["2026-12-27T10:00:00Z", 2],
			["2026-12-27T11:00:00Z", 1],
			["2026-12-28T10:00:00Z", 1],
		]);
	});

	it("ADMIN-03 counts who came in several hours of a day once", () => {
		expect([...crowdOf(hours, false)]).toStrictEqual([
			["2026-12-27", 2],
			["2026-12-28", 1],
		]);
	});

	it("ADMIN-03 is empty when nobody came", () => {
		expect(crowdOf([], true).size).toBe(0);
	});
});

describe("layers", () => {
	it("ADMIN-03 add up what has the same name and moment, and fill in the rest", () => {
		const rows = [
			{ at: "2026-12-27", name: "ok", count: 2 },
			{ at: "2026-12-28", name: "ok", count: 1 },
			{ at: "2026-12-27", name: "ok", count: 3 },
			{ at: "2026-12-28", name: "failed", count: 4 },
		];
		expect(layersOf(["2026-12-27", "2026-12-28"], ["ok", "failed"], rows)).toStrictEqual([
			{ at: "2026-12-27", name: "ok", count: 5 },
			{ at: "2026-12-28", name: "ok", count: 1 },
			{ at: "2026-12-27", name: "failed", count: 0 },
			{ at: "2026-12-28", name: "failed", count: 4 },
		]);
	});

	it("ADMIN-03 leave out names and moments that nobody asked for", () => {
		const rows = [
			{ at: "2026-12-28", name: "unknown", count: 7 },
			{ at: "2026-12-01", name: "ok", count: 7 },
		];
		expect(layersOf(["2026-12-28"], ["ok"], rows)).toStrictEqual([
			{ at: "2026-12-28", name: "ok", count: 0 },
		]);
		expect(layersOf(["2026-12-28"], [], rows)).toStrictEqual([]);
	});
});

const crawl = (userAgent: string, count: number, path: string, date: string): CrawlRow => ({
	count,
	dimensions: {
		userAgent,
		verifiedBotCategory: "Search Engine Crawler",
		clientRequestHTTPHost: "markos.cat",
		clientRequestPath: path,
		date,
	},
});

describe("robots", () => {
	it.each([
		["Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", "Googlebot"],
		["Mozilla/5.0 (compatible; Yahoo! Slurp; http://help.yahoo.com)", "Slurp"],
		["facebookexternalhit/1.1", "facebookexternalhit/1.1"],
		["x".repeat(60), "x".repeat(40)],
	])("ADMIN-03 %s is %s", (agent, name) => {
		expect(robotOf(agent)).toBe(name);
	});

	it("ADMIN-03 are one line each, with every page once and the last day", () => {
		const rows = [
			crawl("bingbot/2.0", 1, "/", "2026-12-28"),
			crawl("Googlebot/2.1", 2, "/", "2026-12-27"),
			crawl("Mozilla Googlebot/2.1", 3, "/zh", "2026-12-28"),
			crawl("Googlebot/2.1", 1, "/", "2026-12-26"),
		];
		expect(crawlersOf(rows)).toStrictEqual([
			{
				name: "Googlebot",
				kind: "Search Engine Crawler",
				count: 6,
				pages: ["markos.cat/", "markos.cat/zh"],
				last: "2026-12-28",
			},
			{
				name: "bingbot",
				kind: "Search Engine Crawler",
				count: 1,
				pages: ["markos.cat/"],
				last: "2026-12-28",
			},
		]);
	});
});

describe("search engines", () => {
	it.each([
		"google.com",
		"www.google.com.au",
		"m.baidu.com",
		"so.com",
		"bing.com",
		"www.bing.com",
		"cn.bing.com",
		"search.yahoo.com",
		"uk.search.yahoo.com",
		"search.brave.com",
		"chatgpt.com",
		"WWW.GOOGLE.COM",
	])("ADMIN-03 %s is one", (host) => {
		expect(isEngine(host)).toBe(true);
	});

	it.each([
		"",
		"mail.google.com",
		"google",
		"notgoogle.com",
		"google.com/x",
		"x.bing.com",
		"wwwxgoogle.com",
		"www.bingxcom",
		"bing.com.evil.test",
		"yahoo.com",
		"1.search.yahoo.com",
		"brave.com",
		"chatgpt.com.evil.test",
		"github.com",
	])("ADMIN-03 %j is none", (host) => {
		expect(isEngine(host)).toBe(false);
	});
});
