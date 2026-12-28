/** The owner's pages about health and search, with the answers of the server made up. */
import type { Page } from "@playwright/test";

import type { Health, Layer, Search } from "../../src/domain/admin.ts";
import type { Google } from "../../src/domain/seo.ts";
import { expect, test } from "./setup.ts";

const DAYS = ["2026-12-26", "2026-12-27", "2026-12-28"];
/** The same number on every day. */
const daily = (name: string, count: number): readonly Layer[] =>
	DAYS.map((at) => ({ at, name, count }));

const HEALTH: Health = {
	speeds: [
		{
			host: "markos.cat",
			samples: 412,
			lcp: 2780,
			inp: 64,
			fcp: 1240,
			ttfb: 310,
			cls: 0.02,
			grades: {
				lcp: [280, 100, 20],
				inp: [400, 0, 0],
				fcp: [390, 10, 0],
				ttfb: [400, 0, 0],
				cls: [396, 4, 0],
			},
		},
		{
			host: "blog.markos.cat",
			samples: 96,
			lcp: 4630,
			inp: 0,
			fcp: 2100,
			ttfb: 1900,
			cls: 0.31,
			grades: {
				lcp: [20, 30, 46],
				inp: [0, 0, 0],
				fcp: [60, 30, 6],
				ttfb: [40, 20, 36],
				cls: [50, 10, 36],
			},
		},
	],
	workers: [
		{
			name: "mysite",
			requests: 38_211,
			errors: 3,
			cpu: 4.2,
			runs: [...daily("ok", 12_736), ...daily("failed", 1)],
		},
		{
			name: "blog",
			requests: 14_120,
			errors: 9912,
			cpu: 11.7,
			runs: [...daily("ok", 1403), ...daily("failed", 3304)],
		},
	],
	flow: [...daily("2xx", 10_400), ...daily("3xx", 7), ...daily("4xx", 1740), ...daily("5xx", 5)],
	broken: [
		{ host: "markos.cat", path: "/.env", status: 404, count: 2120 },
		{ host: "blog.markos.cat", path: "/wp-login.php", status: 404, count: 1410 },
		{ host: "blog.markos.cat", path: "/zh/pages/about", status: 404, count: 640 },
		{ host: "markos.cat", path: "/favicon.ico", status: 404, count: 88 },
		{ host: "blog.markos.cat", path: "/feed.xml", status: 500, count: 14 },
		{ host: "markos.cat", path: "/old", status: 404, count: 3 },
	],
};
const SEARCH: Search = {
	crawls: [
		...daily("Search Engine Crawler", 140),
		...daily("AI Crawler", 32),
		...daily("Page Preview", 2),
	],
	crawlers: [
		{
			name: "Googlebot",
			kind: "Search Engine Crawler",
			count: 420,
			pages: ["markos.cat/", "markos.cat/zh"],
			last: "2026-12-28",
		},
		{
			name: "GPTBot",
			kind: "AI Crawler",
			count: 96,
			pages: ["blog.markos.cat/zh"],
			last: "2026-12-27",
		},
	],
	engines: [
		{ name: "www.google.com", count: 41 },
		{ name: "cn.bing.com", count: 7 },
	],
};
const hit = (name: string, clicks: number, impressions: number, position: number) => ({
	name,
	clicks,
	impressions,
	ctr: clicks / impressions,
	position,
});
const GOOGLE: Google = {
	total: { clicks: 38, impressions: 1240, ctr: 38 / 1240, position: 14.27 },
	days: [2, 5, 0, 9, 12, 7, 3].map((clicks, index) => ({
		at: `2026-12-${22 + index}`,
		clicks,
		impressions: clicks * 30 + 11,
	})),
	unfinished: "2026-12-27",
	queries: [hit("mark chu", 21, 90, 1.4), hit("markos", 4, 610, 22.8)],
	pages: [hit("https://markos.cat/", 30, 800, 9.1)],
	sitemaps: [
		{
			url: "https://markos.cat/sitemap.xml",
			read: "2026-12-26T03:00:00Z",
			isPending: false,
			pages: 2,
			errors: 0,
			warnings: 0,
		},
	],
};

const letIn = (page: Page, answers: Readonly<Record<string, unknown>>) =>
	page.route("**/api/admin/**", (route) => {
		const answer = answers[new URL(route.request().url()).pathname.slice("/api/admin/".length)];
		return typeof answer === "number"
			? route.fulfill({ status: answer, json: {} })
			: route.fulfill({ json: answer ?? { isOwner: true } });
	});

/** What is wider than its place, also where the rest is cut off instead of scrolled to. */
const tooWide = (page: Page) =>
	page.evaluate(() =>
		[...document.querySelectorAll("html, aside, header, section, section > *, dialog")]
			.filter(
				(element) =>
					element.scrollWidth > element.clientWidth + 1 &&
					!["auto", "scroll"].includes(getComputedStyle(element).overflowX),
			)
			.map((element) => `${element.tagName} ${element.textContent.slice(0, 40)}`),
	);

const panel = (page: Page, title: string) =>
	page
		.locator("section")
		.filter({ has: page.getByRole("heading", { level: 2, name: title, exact: true }) });
/** Lines under a title that only explain it. */
const explanations = (page: Page) => page.locator(":is(h1, h2) + p, section > header + p, dd + dd");

test("ADMIN-13 what needs attention is at the top, and scans are not in it", async ({ page }) => {
	await letIn(page, { health: HEALTH });
	await page.goto("/admin?tab=health");
	const first = page.locator("section").first();
	await expect(first.getByRole("heading")).toHaveText("告警");
	const alerts = first.getByRole("listitem");
	await expect(alerts).toHaveText([
		"Worker blog 错误率 70.2%9,912 次",
		"blog.markos.cat/feed.xml 返回 5xx14 次",
		"blog.markos.cat/zh/pages/about 返回 404640 次",
		"blog.markos.cat LCP 未达标4.63 s",
		"blog.markos.cat CLS 未达标0.31",
	]);
	await expect(alerts.first().getByLabel("严重")).toBeVisible();
	await expect(alerts.last().getByLabel("警告")).toBeVisible();

	const table = page.getByRole("table", { name: "错误请求" });
	const rows = table.getByRole("row");
	await expect(rows).toHaveCount(7);
	await expect(rows.nth(1)).toContainText("/zh/pages/about");
	await expect(rows.nth(1)).toContainText("站点异常");
	await expect(rows.last()).toContainText("漏洞扫描");
	await page.getByRole("button", { name: "仅站点异常" }).click();
	await expect(rows).toHaveCount(4);
	await expect(table).not.toContainText("漏洞扫描");
	await expect(explanations(page)).toHaveCount(0);
	await expect.poll(() => tooWide(page)).toStrictEqual([]);
});

test("ADMIN-13 the answers, the speeds and the Workers are drawn", async ({ page }) => {
	await letIn(page, { health: HEALTH });
	await page.goto("/admin?tab=health");
	const answers = panel(page, "响应状态码");
	await expect(answers.getByRole("img", { name: "响应状态码趋势" })).toBeVisible();
	await expect(answers.getByRole("listitem")).toHaveText([
		"2xx31,200",
		"3xx21",
		"4xx5,220",
		"5xx15",
	]);

	const speeds = panel(page, "Core Web Vitals · markos.cat");
	await expect(speeds).toContainText("LCP2.78 s");
	await expect(speeds.getByRole("img", { name: "良好 70%，待改进 25%，较差 5%" })).toBeVisible();
	// Nobody has measured it there.
	await expect(panel(page, "Core Web Vitals · blog.markos.cat")).toContainText("INP—");

	const blog = panel(page, "Worker · blog");
	await expect(blog).toContainText("错误率 70.2%");
	await expect(blog).toContainText("CPU P50 11.7 ms");
	await expect(blog.getByRole("img", { name: "Worker blog 调用趋势" })).toBeVisible();
	await expect(blog.getByRole("listitem")).toHaveText(["成功4,209", "错误9,912"]);
});

test("ADMIN-13 says so when nothing needs attention", async ({ page }) => {
	await letIn(page, { health: { speeds: [], workers: [], flow: [], broken: [] } });
	await page.goto("/admin?tab=health");
	await expect(page.getByText("无告警")).toBeVisible();
	await expect(page.getByRole("heading", { name: "告警" })).toHaveCount(0);
});

test("ADMIN-27 how the site does in Google, and who reads it", async ({ page }) => {
	await letIn(page, { google: GOOGLE, search: SEARCH });
	await page.goto("/admin?tab=seo");
	const tiles = page.getByRole("group", { name: "指标" }).getByRole("button");
	await expect(tiles).toHaveText(["点击次数38", "展示次数1,240", "点击率3.1%"]);
	await expect(page.getByRole("img", { name: "点击次数趋势" })).toBeVisible();
	await tiles.nth(1).click();
	await expect(page.getByRole("img", { name: "展示次数趋势" })).toBeVisible();
	await expect(page.getByRole("img", { name: "点击次数趋势" })).toHaveCount(0);
	await expect(page.getByRole("table", { name: "搜索词" })).toContainText("mark chu");
	await expect(page.getByRole("table", { name: "搜索结果页面" })).toContainText(
		"https://markos.cat/",
	);
	await expect(page.getByRole("table", { name: "站点地图" })).toContainText("sitemap.xml");
	await expect(page.getByText("平均排名 14.3")).toBeVisible();

	await expect(page.getByRole("img", { name: "爬虫请求趋势" })).toBeVisible();
	await expect(panel(page, "爬虫请求").getByRole("listitem")).toHaveText([
		"搜索引擎420",
		"AI 训练96",
		"其他6",
	]);
	await expect(page.getByText("www.google.com")).toBeVisible();
	await expect(explanations(page)).toHaveCount(0);
	await expect.poll(() => tooWide(page)).toStrictEqual([]);
});

test("ADMIN-27 what one robot has read, and back", async ({ page }) => {
	await letIn(page, { google: GOOGLE, search: SEARCH });
	await page.goto("/admin?tab=seo");
	const opener = page.getByRole("button", { name: "查看 Googlebot" });
	await opener.press("Enter");
	const drawer = page.getByRole("dialog", { name: "爬虫 Googlebot" });
	await expect(drawer).toContainText("搜索引擎");
	await expect(drawer.getByRole("listitem")).toHaveText(["markos.cat/", "markos.cat/zh"]);
	expect(await tooWide(page)).toStrictEqual([]);
	await page.keyboard.press("Escape");
	await expect(drawer).toHaveCount(0);
	await expect(opener).toBeFocused();
	await expect(page.getByRole("table", { name: "爬虫明细" }).getByRole("row")).toHaveCount(3);
});

test("ADMIN-27 explains how to connect Google, and what may be wrong", async ({ page }) => {
	await letIn(page, { google: 503, search: SEARCH });
	await page.goto("/admin?tab=seo");
	const setup = panel(page, "连接 Google Search Console");
	await expect(setup.getByRole("listitem")).toHaveCount(4);
	await expect(setup.getByText("GOOGLE_SERVICE_ACCOUNT")).toBeVisible();
	await page.unroute("**/api/admin/**");
	await letIn(page, { google: 502, search: SEARCH });
	await page.reload();
	await expect(page.getByText(/^Google API 请求失败/u)).toBeVisible();
	await expect(page.getByRole("table", { name: "爬虫明细" })).toBeVisible();
});

test("ADMIN-28 the site's own pages have what a search engine needs", async ({ page }) => {
	await letIn(page, { google: 503, search: SEARCH });
	await page.goto("/admin?tab=seo");
	const reports = ["https://markos.cat/", "https://markos.cat/zh"].map((url) => panel(page, url));
	for (const report of reports) {
		await expect(report).toContainText("11/11");
		await expect(report.getByLabel("通过", { exact: true })).toHaveCount(11);
	}
	// Opening the page again reads them again.
	await page.route("**/sitemap.xml", (route) => route.fulfill({ status: 404, body: "" }));
	await page.reload();
	for (const report of reports) {
		await expect(report).toContainText("10/11");
		await expect(report.getByLabel("未通过")).toHaveCount(1);
		await expect(report).toContainText("sitemap.xml 未收录该页面，或文件不可读");
	}
	await expect.poll(() => tooWide(page)).toStrictEqual([]);
});
