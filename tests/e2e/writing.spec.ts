import { expect, open, test } from "./setup.ts";

test("WRITE-01 the latest posts lead to the blog", async ({ page }) => {
	await open(page);
	await page.locator("#writing").scrollIntoViewIfNeeded();
	const links = page.locator("#writing li a");
	await expect(links).toHaveCount(3);
	await expect(links.first()).toHaveAttribute("href", "https://me.markchu.work/posts/newest");
	await expect(links.first()).toContainText("December 20, 2026");
});

test("WRITE-03 without posts the page still leads to the blog", async ({ page }) => {
	await page.route("**/api/writing", (route) =>
		route.fulfill({
			status: 503,
			contentType: "application/problem+json",
			json: { type: "about:blank", title: "Temporarily unavailable", status: 503 },
		}),
	);
	await open(page);
	await page.locator("#writing").scrollIntoViewIfNeeded();
	await expect(page.getByText("Everything I write is on the blog.")).toBeVisible();
	await expect(page.getByRole("link", { name: "All posts" })).toHaveAttribute(
		"href",
		"https://me.markchu.work",
	);
});

test("WRITE-05 a blog without posts is not shown as an error", async ({ page, api }) => {
	api.writing = { posts: [] };
	await open(page);
	await page.locator("#writing").scrollIntoViewIfNeeded();
	await expect(page.getByText("Everything I write is on the blog.")).toBeVisible();
});

test("the real API and its database answer the page", async ({ request }) => {
	expect(await (await request.get("/api/health")).json()).toStrictEqual({ status: "ok" });
	const left = await request.put("/api/spectrum/mine", { data: { nm: 532 } });
	expect([200, 429]).toContain(left.status());
	expect((await (await request.get("/api/spectrum")).json()).total).toBeGreaterThan(0);
});
