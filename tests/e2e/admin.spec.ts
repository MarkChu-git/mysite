/** The owner's pages, with the answers of the server made up. */
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import type { Step, Traffic } from "../../src/domain/admin.ts";
import { expect, test } from "./setup.ts";

const ADDRESS = "2001:db8:85a3::8a2e:370:7334";
const ROBOT = "203.0.113.7";
/** Requests in some of the 24 parts of the time. */
const busyIn = (...parts: readonly number[]) =>
	Array.from({ length: 24 }, (_, part) => (parts.includes(part) ? part + 1 : 0));
/** Whose it is, and the ways in. */
const DOOR = "markOS 后台使用通行密钥登录使用 GitHub 登录Mark Chu 的个人网站";
const TRAFFIC: Traffic = {
	requests: 9120,
	visits: 214,
	views: 477,
	bytes: 734_003_200,
	points: [
		{ at: "2026-12-26", requests: 900, bytes: 90_000_000, visitors: 41, visits: 60, views: 180 },
		{ at: "2026-12-27", requests: 4100, bytes: 310_000_000, visitors: 77, visits: 94, views: 201 },
		{ at: "2026-12-28", requests: 4120, bytes: 334_003_200, visitors: 52, visits: 60, views: 96 },
	],
	visitors: [
		{
			ip: ADDRESS,
			country: "CN",
			device: "mobile",
			browser: "MobileSafari",
			system: "iOS",
			robot: "",
			requests: 12,
			visits: 2,
			first: "2026-12-27T10:00:00Z",
			last: "2026-12-28T10:00:00Z",
			activity: busyIn(12, 23),
		},
		{
			ip: ROBOT,
			country: "US",
			device: "desktop",
			browser: "GoogleBot",
			system: "Unknown",
			robot: "Search Engine Crawler",
			requests: 90,
			visits: 9,
			first: "2026-12-26T10:00:00Z",
			last: "2026-12-28T09:00:00Z",
			activity: busyIn(0, 5, 11, 17, 22),
		},
	],
	isPartial: false,
	pages: [{ name: "markos.cat/a/rather/long/address/that/no/phone/has/room/for", count: 300 }],
	referrers: [
		{ name: "", count: 140 },
		{ name: "github.com", count: 22 },
	],
	countries: [
		{ name: "CN", count: 150 },
		{ name: "US", count: 9 },
	],
	systems: [{ name: "MacOSX", count: 120 }],
	browsers: [{ name: "MobileSafari", count: 120 }],
};
const STEPS: readonly Step[] = [
	{
		at: "2026-12-28T10:00:00Z",
		host: "markos.cat",
		path: "/zh",
		status: 200,
		agent:
			"Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1",
		count: 1,
	},
];

/** Answers like the server does for the owner, and remembers what was asked. */
const letIn = async (page: Page) => {
	const asked: URL[] = [];
	await page.route("**/api/admin/**", (route) => {
		const url = new URL(route.request().url());
		asked.push(url);
		const answers: Readonly<Record<string, unknown>> = {
			"/api/admin/me": { isOwner: true },
			"/api/admin/traffic": TRAFFIC,
			"/api/admin/visitor": STEPS,
			"/api/admin/health": { speeds: [], workers: [], flow: [], broken: [] },
		};
		return route.fulfill({ json: answers[url.pathname] });
	});
	return asked;
};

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

const visitors = (page: Page) => page.getByRole("table", { name: "访客明细" });
const rowsOf = (page: Page) => visitors(page).getByRole("row");
const chart = (page: Page, name: string) => page.getByRole("img", { name: `${name}趋势` });

test("ADMIN-02 a stranger sees whose door it is, and nothing behind it", async ({ page }) => {
	const asked: string[] = [];
	page.on("request", (request) => {
		const { pathname } = new URL(request.url());
		if (pathname.startsWith("/api/")) {
			asked.push(pathname);
		}
	});
	await page.route("**/api/admin/me", (route) => route.fulfill({ status: 401, json: {} }));
	await page.goto("/admin");
	await expect(page.getByRole("button", { name: "使用 GitHub 登录" })).toBeVisible();
	await expect(page.locator("main")).toHaveText(DOOR);
	await expect(page.getByRole("navigation")).toHaveCount(0);
	expect(asked).toStrictEqual(["/api/admin/me"]);
});

test("ADMIN-02 tells an account that it may not come in", async ({ page }) => {
	await page.route("**/api/admin/me", (route) => route.fulfill({ status: 401, json: {} }));
	await page.goto("/admin?error=not_owner");
	await expect(page.getByRole("alert")).toHaveText("该账号无访问权限");
});

test("ADMIN-04 the numbers, and the chart of the one that is pressed", async ({ page }) => {
	await letIn(page);
	await page.goto("/admin");
	const tiles = page.getByRole("group", { name: "指标" }).getByRole("button");
	await expect(tiles).toHaveText([
		"独立访客2",
		"访问次数214",
		"页面浏览量477",
		"请求数9,120",
		"传输流量700.0 MB",
	]);
	await expect(tiles.nth(0)).toHaveAttribute("aria-pressed", "true");
	await expect(chart(page, "独立访客")).toBeVisible();

	await tiles.nth(2).click();
	await expect(tiles.nth(2)).toHaveAttribute("aria-pressed", "true");
	await expect(tiles.nth(0)).toHaveAttribute("aria-pressed", "false");
	await expect(chart(page, "页面浏览量")).toBeVisible();
	await expect(chart(page, "独立访客")).toHaveCount(0);

	await tiles.nth(4).press("Enter");
	await expect(chart(page, "传输流量")).toContainText("MB");
	await expect(chart(page, "页面浏览量")).toHaveCount(0);
});

test("ADMIN-04 where the visitors are, on a map", async ({ page }) => {
	await letIn(page);
	await page.goto("/admin");
	const map = page.getByRole("img", { name: "访客地理分布" });
	await expect(map).toBeVisible();
	const lands = map.locator("path");
	expect(await lands.count()).toBeGreaterThan(150);
	// The two countries with visitors have their own, and all the others share one.
	const hues = await lands.evaluateAll((all) => all.map((land) => land.getAttribute("fill")));
	expect(new Set(hues).size).toBe(3);
	const places = page
		.locator("section")
		.filter({ has: page.getByRole("heading", { name: "地理分布" }) });
	await expect(places.getByRole("listitem")).toHaveText([/中国.*150$/u, /美国.*9$/u]);
});

test("ADMIN-04 the visitors, sorted and filtered", async ({ page }) => {
	await letIn(page);
	await page.goto("/admin");
	const rows = rowsOf(page);
	await expect(rows).toHaveCount(3);
	await expect(rows.nth(1)).toContainText(ADDRESS);
	await expect(rows.nth(1)).toContainText("中国");
	await expect(rows.nth(1)).toContainText("Mobile Safari");

	await visitors(page).getByRole("button", { name: "按请求数排序" }).click();
	await expect(visitors(page).getByRole("columnheader", { name: "请求数" })).toHaveAttribute(
		"aria-sort",
		"descending",
	);
	await expect(rows.nth(1)).toContainText(ROBOT);

	const kinds = page.getByRole("radiogroup", { name: "访客类型" });
	await kinds.getByRole("radio", { name: "非爬虫" }).click();
	await expect(rows).toHaveCount(2);
	await expect(rows.nth(1)).toContainText(ADDRESS);
	await kinds.getByRole("radio", { name: "爬虫", exact: true }).click();
	await expect(rows).toHaveCount(2);
	await expect(rows.nth(1)).toContainText("搜索引擎");

	const filter = page.getByRole("searchbox", { name: "筛选访客" });
	await filter.fill("ios");
	await expect(rows).toHaveCount(1);
	await expect(page.getByText("暂无数据")).toBeVisible();
	await kinds.getByRole("radio", { name: "全部" }).click();
	await expect(rows).toHaveCount(2);
	await expect(rows.nth(1)).toContainText(ADDRESS);
	await filter.fill("美国");
	await expect(rows).toHaveCount(2);
	await expect(rows.nth(1)).toContainText(ROBOT);
	await filter.fill(" 2001:DB8 ");
	await expect(rows).toHaveCount(2);
	await expect(rows.nth(1)).toContainText(ADDRESS);
	await filter.clear();
	await expect(rows).toHaveCount(3);
});

test("ADMIN-04 what one visitor did, with the keyboard alone", async ({ page }) => {
	const asked = await letIn(page);
	await page.goto("/admin");
	const opener = page.getByRole("button", { name: `查看 ${ADDRESS}` });
	await opener.press("Enter");
	const drawer = page.getByRole("dialog", { name: `访客 ${ADDRESS}` });
	const steps = drawer.getByRole("table", { name: "请求记录" }).getByRole("row");
	await expect(steps).toHaveCount(2);
	await expect(steps.nth(1)).toContainText("markos.cat/zh");
	await expect(steps.nth(1)).toContainText("200");
	await expect(drawer).toContainText("移动端");
	expect(asked.at(-1)!.searchParams.get("ip")).toBe(ADDRESS);
	expect(await tooWide(page)).toStrictEqual([]);

	await page.keyboard.press("Escape");
	await expect(drawer).toHaveCount(0);
	await expect(opener).toBeFocused();

	await page.keyboard.press("Enter");
	await expect(drawer).toBeVisible();
	await page.keyboard.press("Tab");
	await expect(drawer.getByRole("button", { name: "关闭" })).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(drawer).toHaveCount(0);
	await expect(opener).toBeFocused();
});

test("ADMIN-04 Escape works while the drawer is still on its way", async ({ page }) => {
	await letIn(page);
	await page.goto("/admin");
	const opener = page.getByRole("button", { name: `查看 ${ADDRESS}` });
	const drawer = page.getByRole("dialog");
	for (let time = 0; time < 8; time += 1) {
		await opener.press("Enter");
		await expect(drawer).toBeFocused();
		await page.keyboard.press("Escape");
		await expect(drawer).toHaveCount(0);
		await expect(opener).toBeFocused();
	}
});

test("ADMIN-04 a press anywhere on a line opens it, and the button closes it", async ({ page }) => {
	await letIn(page);
	await page.goto("/admin");
	await rowsOf(page).filter({ hasText: ROBOT }).getByText("美国").click();
	const drawer = page.getByRole("dialog", { name: `访客 ${ROBOT}` });
	// Reading in it does not close it.
	await drawer.getByText("首次访问").click();
	await expect(drawer).toBeVisible();
	await drawer.getByRole("button", { name: "关闭" }).click();
	await expect(drawer).toHaveCount(0);
	await expect(visitors(page)).toBeVisible();
});

test("ADMIN-04 a press beside one visitor goes back to all of them", async ({ page, isMobile }) => {
	await letIn(page);
	await page.goto("/admin");
	const opener = page.getByRole("button", { name: `查看 ${ADDRESS}` });
	await opener.press("Enter");
	const drawer = page.getByRole("dialog");
	await expect(drawer).toBeVisible();
	if (isMobile) {
		// It is nearly as wide as the window. Only a finger's edge is beside it.
		await expect.poll(async () => (await drawer.boundingBox())?.x).toBe(8);
		return;
	}
	await page.mouse.click(100, 300);
	await expect(drawer).toHaveCount(0);
	await expect(opener).toBeFocused();
});

test("ADMIN-04 the address keeps the page, the time and the site", async ({ page }) => {
	const asked = await letIn(page);
	await page.goto("/admin");
	await page.getByRole("radio", { name: "24 小时" }).click();
	await expect(page).toHaveURL(/range=day/u);
	await expect.poll(() => asked.at(-1)!.searchParams.get("range")).toBe("day");
	await page.getByRole("radio", { name: "博客" }).click();
	await expect(page).toHaveURL(/host=blog/u);
	await expect.poll(() => asked.at(-1)!.searchParams.get("host")).toBe("blog");

	const pages = page.getByRole("navigation", { name: "后台" });
	const title = page.getByRole("heading", { level: 1 });
	await expect(pages.getByRole("link", { name: "流量" })).toHaveAttribute("aria-current", "page");
	await pages.getByRole("link", { name: "监控" }).click();
	await expect(title).toHaveText("监控");
	await expect(pages.getByRole("link", { name: "监控" })).toHaveAttribute("aria-current", "page");
	await expect.poll(() => asked.at(-1)!.pathname).toBe("/api/admin/health");
	expect(asked.at(-1)!.search).toBe("?range=day&host=blog");

	await page.reload();
	await expect(title).toHaveText("监控");
	for (const name of ["24 小时", "博客"]) {
		await expect(page.getByRole("radio", { name })).toBeChecked();
	}
	await page.goBack();
	await expect(visitors(page)).toBeVisible();
	await expect(page).toHaveURL(/host=blog/u);
});

test("ADMIN-04 nothing is wider than its place", async ({ page }) => {
	await letIn(page);
	await page.goto("/admin");
	await expect(rowsOf(page)).toHaveCount(3);
	await expect(page.getByRole("img", { name: "访客地理分布" })).toBeVisible();
	await expect(page.getByText("macOS")).toBeVisible();
	await expect.poll(() => tooWide(page)).toStrictEqual([]);
	// A long name gives way to its number, which nobody should have to scroll to.
	const lists = await page
		.locator("section ol")
		.evaluateAll((all) => all.map((list) => list.scrollWidth - list.clientWidth));
	expect(lists).toStrictEqual([0, 0, 0, 0, 0]);
});

test("ADMIN-04 has no accessibility faults that axe can find", async ({ page }) => {
	await letIn(page);
	const faults = async () => {
		const { violations } = await new AxeBuilder({ page }).analyze();
		return violations.map(({ id, nodes }) => `${id} ${nodes.map(({ html }) => html).join(" ")}`);
	};
	await page.goto("/admin?tab=health");
	await expect(page.getByText("无告警")).toBeVisible();
	expect(await faults()).toStrictEqual([]);
	await page.goto("/admin");
	await expect(page.getByRole("img", { name: "访客地理分布" })).toBeVisible();
	expect(await faults()).toStrictEqual([]);
	await page.getByRole("button", { name: `查看 ${ADDRESS}` }).click();
	const drawer = page.getByRole("dialog");
	await expect(drawer.getByRole("row")).toHaveCount(2);
	await drawer.evaluate((element) =>
		Promise.all(element.parentElement!.getAnimations().map(({ finished }) => finished)),
	);
	expect(await faults()).toStrictEqual([]);
});

test("ADMIN-04 says so when a part does not arrive", async ({ page }) => {
	await page.route("**/api/admin/**", (route) =>
		route.request().url().endsWith("/me")
			? route.fulfill({ json: { isOwner: true } })
			: route.fulfill({ status: 502, json: {} }),
	);
	await page.goto("/admin");
	await expect(page.getByRole("status")).toHaveText("Cloudflare API 请求失败，将自动重试");
});

test("ADMIN-04 keeps old numbers apart from new ones, and drops them when the session is over", async ({
	page,
}) => {
	let status = 200;
	await page.route("**/api/admin/**", (route) => {
		const isMe = route.request().url().endsWith("/me");
		return isMe && status !== 401
			? route.fulfill({ json: { isOwner: true } })
			: route.fulfill({ status, json: status === 200 ? TRAFFIC : {} });
	});
	await page.goto("/admin");
	await expect(visitors(page)).toContainText(ADDRESS);
	status = 502;
	await page.getByRole("radio", { name: "30 天" }).click();
	await expect(page.getByRole("status")).toContainText("Cloudflare API 请求失败");
	await expect(page.getByText(ADDRESS)).toHaveCount(0);
	status = 401;
	await page.getByRole("radio", { name: "24 小时" }).click();
	await expect(page.getByRole("button", { name: "使用 GitHub 登录" })).toBeVisible();
	await expect(page.locator("main")).toHaveText(DOOR);
});

test("ADMIN-04 says so when signing out did not work", async ({ page }) => {
	await letIn(page);
	await page.route("**/api/auth/sign-out", (route) => route.fulfill({ status: 500, json: {} }));
	await page.goto("/admin");
	await page.getByRole("button", { name: "退出登录" }).click();
	await expect(page.getByRole("alert")).toContainText("退出失败，会话仍有效");
});

test("ADMIN-04 has no line under a title that only explains it", async ({ page }) => {
	await letIn(page);
	await page.goto("/admin");
	await expect(visitors(page)).toBeVisible();
	await expect(page.locator(":is(h1, h2) + p, section > header + p, dd + dd")).toHaveCount(0);
});
