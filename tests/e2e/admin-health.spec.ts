/** The owner's pages about health and search, with the answers of the server made up. */
import type { Page } from "@playwright/test";

import type { Health, Search } from "../../src/domain/admin.ts";
import type { Google } from "../../src/domain/seo.ts";
import { expect, test } from "./setup.ts";

const HEALTH: Health = {
	speeds: [
		{ host: "markos.cat", samples: 412, lcp: 2780, inp: 64, fcp: 1240, ttfb: 310, cls: 0.02 },
		{ host: "blog.markos.cat", samples: 96, lcp: 4630, inp: 0, fcp: 2100, ttfb: 1900, cls: 0.31 },
	],
	workers: [
		{ name: "mysite", requests: 38_211, errors: 3, cpu: 4.2 },
		{ name: "blog", requests: 14_120, errors: 9912, cpu: 11.7 },
	],
	statuses: [
		{ name: "200", count: 31_220 },
		{ name: "404", count: 5210 },
		{ name: "500", count: 14 },
	],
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

const fits = (page: Page) =>
	page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test("ADMIN-13 what needs attention is at the top, and scans are not in it", async ({ page }) => {
	await letIn(page, { health: HEALTH });
	await page.goto("/admin?tab=health");
	const first = page.getByRole("region").or(page.locator("section")).first();
	await expect(first.getByRole("heading")).toHaveText("要处理（5）");
	const alerts = first.getByRole("listitem");
	await expect(alerts.nth(0)).toContainText("9,912 次");
	await expect(alerts.nth(0)).toContainText("博客 Worker 报错");
	await expect(alerts.nth(0)).toContainText("70.2%");
	await expect(first).toContainText("blog.markos.cat/zh/pages/about 返回 404");
	await expect(first).not.toContainText(".env");

	const rows = page.getByRole("table", { name: "打不开的地址" }).getByRole("row");
	await expect(rows).toHaveCount(7);
	await expect(rows.nth(1)).toContainText("/zh/pages/about");
	await expect(rows.last()).toContainText("扫描");
	await page.getByRole("checkbox", { name: "也显示不用管的" }).uncheck();
	await expect(rows).toHaveCount(4);
	await expect.poll(() => fits(page)).toBe(true);
});

test("ADMIN-13 says so when nothing needs attention", async ({ page }) => {
	await letIn(page, { health: { speeds: [], workers: [], statuses: [], broken: [] } });
	await page.goto("/admin?tab=health");
	await expect(page.getByRole("heading", { name: "没有要处理的问题" })).toBeVisible();
});

test("ADMIN-27 how the site does in Google, and who reads it", async ({ page }) => {
	await letIn(page, { google: GOOGLE, search: SEARCH });
	await page.goto("/admin?tab=seo");
	await expect(page.getByText("3.06%")).toBeVisible();
	await expect(page.getByRole("img", { name: "每天的点击" })).toBeVisible();
	await expect(page.getByRole("table", { name: "搜索词", exact: true })).toContainText("mark chu");
	await expect(page.getByText("www.google.com")).toBeVisible();
	await page.getByRole("button", { name: "打开 Googlebot" }).press("Enter");
	await expect(page.getByRole("listitem").filter({ hasText: /^markos\.cat\/zh$/u })).toBeVisible();
	await page.getByRole("button", { name: "回到全部爬虫" }).click();
	await expect(page.getByRole("table", { name: "爬虫" })).toBeVisible();
	await expect.poll(() => fits(page)).toBe(true);
});

test("ADMIN-27 explains how to connect Google, and what may be wrong", async ({ page }) => {
	await letIn(page, { google: 503, search: SEARCH });
	await page.goto("/admin?tab=seo");
	await expect(page.getByRole("heading", { name: "接上 Google Search Console" })).toBeVisible();
	await expect(page.getByText("GOOGLE_SERVICE_ACCOUNT")).toBeVisible();
	await page.unroute("**/api/admin/**");
	await letIn(page, { google: 502, search: SEARCH });
	await page.reload();
	await expect(page.getByText(/Google 没有给数据/u)).toBeVisible();
});

test("ADMIN-28 the site's own pages have what a search engine needs", async ({ page }) => {
	await letIn(page, { google: 503, search: SEARCH });
	await page.goto("/admin?tab=seo");
	for (const address of ["https://markos.cat/", "https://markos.cat/zh"]) {
		const report = page
			.locator("section")
			.filter({ has: page.getByRole("heading", { name: address, exact: true }) });
		await expect(report).toContainText("没问题");
	}
	await page.route("**/sitemap.xml", (route) => route.fulfill({ status: 404, body: "" }));
	await page.getByRole("button", { name: "再查一次" }).click();
	await expect(page.getByRole("listitem").filter({ hasText: "在站点地图里" })).toHaveCount(2);
	await expect(page.getByText("没问题")).toHaveCount(0);
});
