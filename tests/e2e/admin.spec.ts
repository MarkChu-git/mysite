/** The owner's pages, with the answers of the server made up. */
import type { Page } from "@playwright/test";

import type { Step, Traffic } from "../../src/domain/admin.ts";
import { expect, test } from "./setup.ts";

const ADDRESS = "2001:db8:85a3::8a2e:370:7334";
const TRAFFIC: Traffic = {
	requests: 9120,
	visits: 214,
	views: 477,
	bytes: 734_003_200,
	points: [
		{ at: "2026-12-26", requests: 900, views: 180 },
		{ at: "2026-12-27", requests: 4100, views: 201 },
		{ at: "2026-12-28", requests: 4120, views: 96 },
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
		},
		{
			ip: "203.0.113.7",
			country: "US",
			device: "desktop",
			browser: "GoogleBot",
			system: "Unknown",
			robot: "Search Engine Crawler",
			requests: 90,
			visits: 9,
			first: "2026-12-26T10:00:00Z",
			last: "2026-12-28T09:00:00Z",
		},
	],
	isPartial: false,
	pages: [{ name: "markos.cat/", count: 300 }],
	referrers: [
		{ name: "", count: 140 },
		{ name: "github.com", count: 22 },
	],
	countries: [{ name: "CN", count: 150 }],
	systems: [{ name: "iOS", count: 120 }],
	browsers: [{ name: "MobileSafari", count: 120 }],
};
const STEPS: readonly Step[] = [
	{
		at: "2026-12-28T10:00:00Z",
		host: "markos.cat",
		path: "/zh",
		status: 200,
		agent: "Safari",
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
		};
		return route.fulfill({ json: answers[url.pathname] });
	});
	return asked;
};

test("ADMIN-02 a stranger sees a button and nothing else", async ({ page }) => {
	const asked: string[] = [];
	page.on("request", (request) => {
		const { pathname } = new URL(request.url());
		if (pathname.startsWith("/api/")) {
			asked.push(pathname);
		}
	});
	await page.route("**/api/admin/me", (route) => route.fulfill({ status: 401, json: {} }));
	await page.goto("/admin");
	await expect(page.getByRole("button", { name: "用 GitHub 登录" })).toBeVisible();
	await expect(page.locator("main")).toHaveText("后台用 GitHub 登录");
	await expect(page.getByRole("banner")).toHaveCount(0);
	expect(asked).toStrictEqual(["/api/admin/me"]);
});

test("ADMIN-02 says who may come in to someone who may not", async ({ page }) => {
	await page.route("**/api/admin/me", (route) => route.fulfill({ status: 401, json: {} }));
	await page.goto("/admin?error=not_owner");
	await expect(page.getByRole("alert")).toContainText("只有站长的 GitHub 账号能进来");
});

test("ADMIN-04 the visitors, and what one of them did", async ({ page }) => {
	const asked = await letIn(page);
	await page.goto("/admin");
	const rows = page.getByRole("table", { name: "访客" }).getByRole("row");
	await expect(rows).toHaveCount(3);
	await expect(rows.nth(1)).toContainText(ADDRESS);
	await expect(page.getByText("700.0 MB")).toBeVisible();
	await expect(page.getByRole("img", { name: "每段时间打开了多少次页面" })).toBeVisible();

	await page.getByRole("button", { name: "按请求排序" }).click();
	await expect(page.getByRole("columnheader", { name: "请求" })).toHaveAttribute(
		"aria-sort",
		"descending",
	);
	await expect(rows.nth(1)).toContainText("203.0.113.7");
	await page.getByRole("checkbox", { name: "包括已知爬虫" }).uncheck();
	await expect(rows).toHaveCount(2);

	await page.getByRole("button", { name: `打开 ${ADDRESS}` }).press("Enter");
	const steps = page.getByRole("table", { name: `${ADDRESS} 的请求` });
	await expect(steps.getByRole("row").nth(1)).toContainText("/zh");
	expect(asked.at(-1)!.searchParams.get("ip")).toBe(ADDRESS);
	await page.getByRole("button", { name: "回到全部访客" }).click();
	await expect(page.getByRole("table", { name: "访客" })).toBeVisible();

	await page.getByRole("button", { name: "24 小时" }).click();
	await expect(page).toHaveURL(/range=day/u);
	await expect.poll(() => asked.at(-1)!.searchParams.get("range")).toBe("day");
	await page.getByRole("button", { name: "博客" }).click();
	await expect(page).toHaveURL(/host=blog/u);
	await page.reload();
	await expect(page.getByRole("button", { name: "博客" })).toHaveAttribute("aria-pressed", "true");
	expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("ADMIN-04 says so when a part does not arrive", async ({ page }) => {
	await page.route("**/api/admin/**", (route) =>
		route.request().url().endsWith("/me")
			? route.fulfill({ json: { isOwner: true } })
			: route.fulfill({ status: 502, json: {} }),
	);
	await page.goto("/admin");
	await expect(page.getByRole("status")).toContainText("Cloudflare 没有回应");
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
	await expect(page.getByRole("table", { name: "访客" })).toContainText(ADDRESS);
	status = 502;
	await page.getByRole("button", { name: "30 天" }).click();
	await expect(page.getByRole("status")).toContainText("Cloudflare 没有回应");
	await expect(page.getByText(ADDRESS)).toHaveCount(0);
	status = 401;
	await page.getByRole("button", { name: "24 小时" }).click();
	await expect(page.getByRole("button", { name: "用 GitHub 登录" })).toBeVisible();
	await expect(page.locator("main")).toHaveText("后台用 GitHub 登录");
});

test("ADMIN-04 says so when signing out did not work", async ({ page }) => {
	await letIn(page);
	await page.route("**/api/auth/sign-out", (route) => route.fulfill({ status: 500, json: {} }));
	await page.goto("/admin");
	await page.getByRole("button", { name: "退出" }).click();
	await expect(page.getByRole("alert")).toContainText("你还是登录状态");
});

test("ADMIN-04 has no line under a title that only explains it", async ({ page }) => {
	await letIn(page);
	await page.goto("/admin");
	await expect(page.getByRole("table", { name: "访客" })).toBeVisible();
	await expect(page.locator("section > h2 + p, dd + dd")).toHaveCount(0);
});
