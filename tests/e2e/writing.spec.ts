import { expect, open, test, visitAll } from "./setup.ts";

for (const [path, inBar, inText] of [
	["/", "Blog", "write"],
	["/zh", "博客", "写东西"],
] as const) {
	test(`${path} leads to the blog, and shows none of its posts`, async ({ page }) => {
		await open(page, path);
		await visitAll(page);
		await expect(page.locator("#contact")).toBeAttached();
		await expect(page.locator("a[href*='/posts/']")).toHaveCount(0);
		for (const link of [
			page.getByRole("banner").getByRole("link", { name: inBar }),
			page.getByRole("main").getByRole("link", { name: inText, exact: true }),
			page.locator("#contact").getByRole("link", { name: "Blog" }),
		]) {
			await expect(link).toHaveAttribute("href", "https://blog.markos.cat");
		}
	});
}

test("the real API and its database answer the page", async ({ request }) => {
	expect(await (await request.get("/api/health")).json()).toStrictEqual({ status: "ok" });
	const left = await request.put("/api/spectrum/mine", { data: { nm: 532 } });
	expect([200, 429]).toContain(left.status());
	expect((await (await request.get("/api/spectrum")).json()).total).toBeGreaterThan(0);
});
