/** What the admin says about the site's own pages, and about the days that Google counted. */
import { describe, expect, it } from "vite-plus/test";

import {
	isAllowed,
	reportsOf,
	searchDaysOf,
	widthOf,
	type CheckName,
	type PageFacts,
	type SiteFacts,
} from "#/domain/seo.ts";

const EN = "https://markos.cat/";
const ZH = "https://markos.cat/zh";
const ALTERNATES = [
	{ language: "en", url: "https://markos.cat" },
	{ language: "zh", url: ZH },
	{ language: "x-default", url: EN },
];
const PAGE: PageFacts = {
	url: EN,
	status: 200,
	language: "en",
	title: "markOS, the personal site of Mark Chu",
	description: "Mark Chu builds things for agents, and for the people who work with them",
	headings: ["Mark Chu"],
	canonicals: ["https://markos.cat"],
	alternates: ALTERNATES,
	image: "https://markos.cat/share/en-orange.jpg",
	data: ['{"@context":"https://schema.org","@type":"WebSite"}'],
	robots: [],
};
const CHINESE: PageFacts = {
	...PAGE,
	url: ZH,
	language: "zh-CN",
	title: "markOS，Mark Chu 的个人网站",
	description: "Mark Chu 做的东西，有给 agent 用的，也有给跟 agent 一起干活的人用的",
	canonicals: [ZH],
};
const SITE: SiteFacts = {
	robots: { status: 200, text: "User-agent: *\nAllow: /\nDisallow: /api/\n" },
	sitemap: [EN, ZH],
};

/** How one check of the English page ends when something about it is different. */
const toneOf = (
	name: CheckName,
	page: Partial<PageFacts>,
	site: Partial<SiteFacts> = {},
	other: PageFacts = CHINESE,
) =>
	reportsOf([{ ...PAGE, ...page }, other], { ...SITE, ...site })[0]?.checks.find(
		(check) => check.name === name,
	)?.tone;

describe("ADMIN-22 the site's own pages", () => {
	it("finds nothing wrong with pages that have everything", () => {
		const reports = reportsOf([PAGE, CHINESE], SITE);
		expect(reports.map(({ url }) => url)).toStrictEqual([EN, ZH]);
		for (const { url, checks } of reports) {
			expect(checks, url).toHaveLength(11);
			expect(
				checks.filter(({ tone }) => tone !== "good"),
				url,
			).toStrictEqual([]);
		}
	});

	it("puts the worst first, with what it found", () => {
		const [report] = reportsOf([{ ...PAGE, title: "markOS", description: "" }, CHINESE], SITE);
		expect(report?.checks.slice(0, 2)).toStrictEqual([
			{ name: "description", tone: "poor", found: "" },
			{ name: "title", tone: "fair", found: "markOS" },
		]);
	});

	it("counts a Chinese character as two", () => {
		expect(widthOf("markOS，你好")).toBe(12);
		expect(toneOf("title", { title: "字".repeat(30) })).toBe("good");
		expect(toneOf("title", { title: "字".repeat(31) })).toBe("fair");
		expect(toneOf("description", { description: "a".repeat(161) })).toBe("fair");
		expect(toneOf("title", { title: "  " })).toBe("poor");
	});

	it("wants one heading", () => {
		expect(toneOf("heading", { headings: [] })).toBe("poor");
		expect(toneOf("heading", { headings: [""] })).toBe("poor");
		expect(toneOf("heading", { headings: ["one", "two"] })).toBe("fair");
	});

	it("wants a canonical address that is the page itself", () => {
		expect(toneOf("canonical", { canonicals: [] })).toBe("fair");
		expect(toneOf("canonical", { canonicals: [ZH] })).toBe("poor");
		expect(toneOf("canonical", { canonicals: [EN, ZH] })).toBe("poor");
		expect(toneOf("canonical", { canonicals: ["/"] })).toBe("poor");
	});

	it("wants the languages to point at each other", () => {
		expect(toneOf("alternates", { alternates: ALTERNATES.slice(0, 2) })).toBe("fair");
		expect(toneOf("alternates", { alternates: [] })).toBe("poor");
		// The other page does not point back.
		expect(toneOf("alternates", {}, {}, { ...CHINESE, alternates: [] })).toBe("poor");
		// The language and the page do not fit.
		expect(
			toneOf("alternates", {
				alternates: [
					{ language: "zh", url: EN },
					{ language: "en", url: ZH },
				],
			}),
		).toBe("poor");
		expect(
			toneOf("alternates", {
				alternates: [...ALTERNATES, { language: "fr", url: "https://markos.cat/fr" }],
			}),
		).toBe("poor");
	});

	it("wants a whole address for the picture", () => {
		expect(toneOf("image", { image: "" })).toBe("fair");
		expect(toneOf("image", { image: "/share/en.jpg" })).toBe("fair");
	});

	it.each<[string, readonly string[]]>([
		["fair", []],
		["poor", ["{"]],
		["poor", ["null"]],
		["poor", ["[]"]],
		["poor", ['{"name":"markOS"}']],
		["poor", ['{"@type":"WebSite"}', "oops"]],
		["good", ['[{"@type":"WebSite"},{"@type":"Person"}]']],
		["good", ['{"@graph":[{"@type":"WebSite"}]}']],
		["poor", ['{"@graph":[7]}']],
	])("finds JSON-LD %s when it is %j", (tone, data) => {
		expect(toneOf("data", { data })).toBe(tone);
	});

	it.each([
		["noindex", "poor"],
		["nofollow, NOINDEX", "poor"],
		["none", "poor"],
		["googlebot: noindex", "poor"],
		["index, follow, max-image-preview:none", "good"],
	])("reads %s as %s", (rule, tone) => {
		expect(toneOf("index", { robots: [rule] })).toBe(tone);
	});

	it("wants the page to answer, and to be in the sitemap", () => {
		expect(toneOf("status", { status: 404 })).toBe("poor");
		expect(toneOf("sitemap", {}, { sitemap: [ZH] })).toBe("poor");
		expect(toneOf("sitemap", {}, { sitemap: undefined })).toBe("poor");
	});

	it("takes a missing robots.txt for a yes, and a broken one for a no", () => {
		const text = "User-agent: *\nDisallow: /";
		expect(toneOf("robots", {}, { robots: { status: 200, text } })).toBe("poor");
		expect(toneOf("robots", {}, { robots: { status: 404, text } })).toBe("good");
		expect(toneOf("robots", {}, { robots: { status: 503, text: "" } })).toBe("poor");
		expect(toneOf("robots", {}, { robots: { status: 429, text: "" } })).toBe("poor");
	});
});

describe("ADMIN-23 robots.txt", () => {
	it.each<[string, string, boolean]>([
		["", "/", true],
		["Disallow: /", "/", true],
		["User-agent: *\nDisallow:", "/", true],
		["User-agent: *\nDisallow: /api/", "/api/x", false],
		["User-agent: *\nDisallow: /api/", "/zh", true],
		// The longer rule wins, and of two equal ones the kinder.
		["User-agent: *\nDisallow: /\nAllow: /zh", "/zh", true],
		["User-agent: *\nDisallow: /zh\nAllow: /zh", "/zh", true],
		// Its own rules replace those for all, also when they are in several places.
		["User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nDisallow: /a", "/", true],
		[
			"User-agent: googlebot\nDisallow: /a\nUser-agent: x\nDisallow: /\nUser-agent: googlebot\nDisallow: /b",
			"/b",
			false,
		],
		["User-agent: googlebot\nUser-agent: other\nDisallow: / # all of it", "/", false],
		["User-agent: *\nDisallow: /*.pdf$", "/a/b.pdf", false],
		["User-agent: *\nDisallow: /*.pdf$", "/a/b.pdf?x", true],
		["User-agent: *\r\nCrawl-delay: 3\r\nDisallow: /a.b", "/axb", true],
	])("%j lets Google open %s: %s", (text, path, isOpen) => {
		expect(isAllowed(text, path)).toBe(isOpen);
	});
});

describe("ADMIN-21 the days of Search Console", () => {
	it("fills the days without anything, and leaves out those that are not counted yet", () => {
		expect(
			searchDaysOf([{ at: "2026-12-24", clicks: 2, impressions: 40 }], "2026-12-22"),
		).toStrictEqual([
			{ at: "2026-12-22", clicks: 0, impressions: 0 },
			{ at: "2026-12-23", clicks: 0, impressions: 0 },
			{ at: "2026-12-24", clicks: 2, impressions: 40 },
		]);
		expect(searchDaysOf([], "2026-12-22")).toStrictEqual([]);
	});
});
