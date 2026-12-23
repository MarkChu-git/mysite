import type { Page } from "@playwright/test";

import { expect, open, test, visitAll } from "./setup.ts";

test("WRITE-01 the latest posts lead to the blog", async ({ page }) => {
	await open(page);
	await visitAll(page);
	const links = page.locator("#writing li a");
	await expect(links).toHaveCount(3);
	await expect(links.first()).toHaveAttribute("href", "https://me.markchu.work/posts/newest");
	await expect(links.first()).toContainText("December 20, 2026");
	const drawings = await links.locator("svg").evaluateAll((all) => all.map((svg) => svg.innerHTML));
	expect(new Set(drawings).size).toBe(3);
});

/** The blog can always be reached, with or without its posts. */
const leadsToTheBlog = async (page: Page) => {
	await open(page);
	await visitAll(page);
	await expect(page.locator("#contact")).toBeAttached();
	await expect(page.locator("#writing")).toHaveCount(0);
	for (const link of [
		page.getByRole("banner").getByRole("link", { name: "Blog" }),
		page.getByRole("main").getByRole("link", { name: "write", exact: true }),
	]) {
		await expect(link).toHaveAttribute("href", "https://me.markchu.work");
	}
};

test("WRITE-03 without an answer there is no empty part, and a way to the blog", async ({
	page,
}) => {
	await page.route("**/api/writing", (route) =>
		route.fulfill({
			status: 503,
			contentType: "application/problem+json",
			json: { type: "about:blank", title: "Temporarily unavailable", status: 503 },
		}),
	);
	await leadsToTheBlog(page);
});

test("WRITE-05 a blog without posts is not shown as an error", async ({ page, api }) => {
	api.writing = { posts: [] };
	await leadsToTheBlog(page);
});

test("the real API and its database answer the page", async ({ request }) => {
	expect(await (await request.get("/api/health")).json()).toStrictEqual({ status: "ok" });
	const left = await request.put("/api/spectrum/mine", { data: { nm: 532 } });
	expect([200, 429]).toContain(left.status());
	expect((await (await request.get("/api/spectrum")).json()).total).toBeGreaterThan(0);
});
