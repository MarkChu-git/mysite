/** ADMIN-20: who reads the site for a search engine, and who comes from one. */
import { describe, expect, it } from "vite-plus/test";

import {
	crawlersOf,
	isEngine,
	layersOf,
	robotOf,
	sharesOf,
	type CrawlRow,
} from "#/domain/admin.ts";

const GOOGLE = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const crawl = (userAgent: string, path: string, date: string, count: number): CrawlRow => ({
	count,
	dimensions: {
		userAgent,
		verifiedBotCategory: "Search Engine Crawler",
		clientRequestHTTPHost: "markos.cat",
		clientRequestPath: path,
		date,
	},
});

describe("ADMIN-20 crawlers and search engines", () => {
	it("takes the name of a robot from the line it introduces itself with", () => {
		expect(robotOf(GOOGLE)).toBe("Googlebot");
		expect(robotOf("x".repeat(50))).toBe("x".repeat(40));
	});

	it("puts the visits of one crawler together, the busiest first", () => {
		expect(
			crawlersOf([
				crawl("Bingbot/2.0", "/", "2026-12-20", 3),
				crawl(GOOGLE, "/", "2026-12-26", 2),
				crawl(GOOGLE, "/zh", "2026-12-27", 1),
				crawl(GOOGLE, "/", "2026-12-25", 4),
			]),
		).toStrictEqual([
			{
				name: "Googlebot",
				kind: "Search Engine Crawler",
				count: 7,
				pages: ["markos.cat/", "markos.cat/zh"],
				last: "2026-12-27",
			},
			{
				name: "Bingbot",
				kind: "Search Engine Crawler",
				count: 3,
				pages: ["markos.cat/"],
				last: "2026-12-20",
			},
		]);
	});

	it("shows each kind of robot on every day, also on those without any", () => {
		const rows = [
			{ at: "2026-12-26", name: "AI Crawler", count: 2 },
			{ at: "2026-12-28", name: "AI Crawler", count: 1 },
			{ at: "2026-12-26", name: "AI Crawler", count: 3 },
			{ at: "2026-12-27", name: "Search Engine Crawler", count: 9 },
		];
		const kinds = sharesOf(rows).map(({ name }) => name);
		const layers = layersOf(["2026-12-26", "2026-12-27", "2026-12-28"], kinds, rows);
		expect(layers.map(({ name, count }) => [name, count])).toStrictEqual([
			["Search Engine Crawler", 0],
			["Search Engine Crawler", 9],
			["Search Engine Crawler", 0],
			["AI Crawler", 5],
			["AI Crawler", 0],
			["AI Crawler", 1],
		]);
	});

	it.each([
		["www.google.com", true],
		["cn.bing.com", true],
		["www.baidu.com", true],
		["github.com", false],
		["notgoogle.com", false],
		["", false],
	])("knows whether %s is a search engine: %s", (host, isOne) => {
		expect(isEngine(host)).toBe(isOne);
	});

	it("adds up what has the same name, and keeps the most frequent", () => {
		const rows = [
			{ name: "a", count: 1 },
			{ name: "b", count: 2 },
			{ name: "a", count: 3 },
		];
		expect(sharesOf(rows)).toStrictEqual([
			{ name: "a", count: 4 },
			{ name: "b", count: 2 },
		]);
		expect(sharesOf(rows, 1)).toStrictEqual([{ name: "a", count: 4 }]);
	});
});
