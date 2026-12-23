import type { Page } from "@playwright/test";

import { expect, open, test } from "./setup.ts";

const order = (page: Page) =>
	page.getByRole("list", { name: "Commands" }).getByRole("button").allTextContents();
const projects = (page: Page) =>
	page
		.getByRole("region", { name: "Projects" })
		.getByRole("link")
		.locator("span:first-child")
		.allTextContents();
const command = (page: Page, name: string) =>
	page.getByRole("button", { name: new RegExp(`^${name}, step`, "u") });

test("PIPE-05 the address decides the first picture, before any script runs", async ({
	browser,
}) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	const page = await context.newPage();
	await page.goto("/?p=head.2-grep.all-sort.name");
	expect(await order(page)).toStrictEqual(["head", "grep", "sort"]);
	expect(await projects(page)).toStrictEqual(["AI Resume Match", "Always-OnTrack"]);
	await context.close();
});

test("PIPE-06 an address that makes no sense gives the default", async ({ page }) => {
	const response = await page.goto("/?p=grep.cats--sort.9");
	expect(response?.status()).toBe(200);
	expect(await order(page)).toStrictEqual(["grep", "sort", "head"]);
	expect(await projects(page)).toHaveLength(4);
});

test("PIPE-01 PIPE-02 PIPE-03 each command does its part, and the address follows", async ({
	page,
}) => {
	await open(page);
	await page.getByLabel("Keep projects about").selectOption("study");
	await expect(page).toHaveURL(/p=grep\.study-sort\.recent-head\.4$/u);
	await page.getByLabel("Sort by").selectOption("name");
	await page.getByLabel("Show the first").selectOption("2");
	await expect(page).toHaveURL(/p=grep\.study-sort\.name-head\.2$/u);
	await expect.poll(() => projects(page)).toStrictEqual(["Always-OnTrack", "FIT1051 Wiki"]);
});

test("PIPE-07 Back brings the last pipeline back, and Forward the next", async ({ page }) => {
	await open(page);
	const before = await projects(page);
	await page.getByLabel("Keep projects about").selectOption("web");
	await expect.poll(() => projects(page)).toStrictEqual(["FIT1051 Wiki"]);
	await page.goBack();
	await expect(page.getByLabel("Keep projects about")).toHaveValue("all");
	await expect.poll(() => projects(page)).toStrictEqual(before);
	await expect(page).toHaveURL(/\/$/u);
	await page.goForward();
	await expect(page.getByLabel("Keep projects about")).toHaveValue("web");
});

test("PIPE-08 dragging a glass past its neighbour swaps them", async ({ page }) => {
	await open(page);
	const from = (await command(page, "head").boundingBox())!;
	const to = (await command(page, "grep").boundingBox())!;
	const y = from.y + from.height / 2;
	await page.mouse.move(from.x + from.width / 2, y);
	await page.mouse.down();
	await page.mouse.move(to.x - 30, y, { steps: 24 });
	await page.mouse.up();
	await expect.poll(() => order(page)).toStrictEqual(["head", "grep", "sort"]);
	await expect(page).toHaveURL(/p=head\.4-grep\.all-sort\.recent$/u);
});

test("PIPE-08 a glass that is let go near its place goes back, and nothing is recorded", async ({
	page,
}) => {
	await open(page);
	const box = (await command(page, "sort").boundingBox())!;
	await page.mouse.move(box.x + 8, box.y + 8);
	await page.mouse.down();
	await page.mouse.move(box.x + 20, box.y + 8, { steps: 6 });
	await page.mouse.up();
	expect(await order(page)).toStrictEqual(["grep", "sort", "head"]);
	await expect(page).toHaveURL(/\/$/u);
	await expect
		.poll(async () => Math.abs((await command(page, "sort").boundingBox())!.x - box.x))
		.toBeLessThan(1);
});

test("PIPE-09 arrow keys move a command, and it keeps the focus", async ({ page }) => {
	await open(page);
	await command(page, "head").focus();
	await page.keyboard.press("ArrowLeft");
	await expect(command(page, "head")).toBeFocused();
	await expect(command(page, "head")).toHaveAccessibleName("head, step 2 of 3");
	await page.keyboard.press("ArrowLeft");
	await page.keyboard.press("ArrowLeft");
	await expect.poll(() => order(page)).toStrictEqual(["head", "grep", "sort"]);
	await expect(command(page, "head")).toBeFocused();
	await page.keyboard.press("ArrowRight");
	await expect.poll(() => order(page)).toStrictEqual(["grep", "head", "sort"]);
});

test("PIPE-10 a screen reader hears how many projects are left", async ({ page }) => {
	await open(page);
	const status = page.getByRole("region", { name: "Projects" }).getByRole("status");
	await expect(status).toHaveText("4 of 7 projects");
	await page.getByLabel("Keep projects about").selectOption("web");
	await expect(status).toHaveText("1 of 7 projects");
});

test("PIPE-11 an empty result says why, and one press starts over", async ({ page }) => {
	await open(page, "/?p=head.1-grep.web-sort.recent");
	await expect(page.getByText("head left nothing for grep to find.")).toBeVisible();
	await expect(page.getByText("0 of 7 projects")).toBeVisible();
	await page.getByRole("button", { name: "Start over" }).click();
	await expect.poll(() => projects(page)).toHaveLength(4);
	await expect(page).toHaveURL(/\/$/u);
});

test("PIPE-04 the same commands in another order give another result", async ({ page }) => {
	await open(page, "/?p=grep.infra-sort.recent-head.3");
	expect(await projects(page)).toStrictEqual(["typesafe-mcp", "davloom", "OnTrack Pair Relay"]);
	await command(page, "head").press("ArrowLeft");
	await command(page, "head").press("ArrowLeft");
	await expect.poll(() => order(page)).toStrictEqual(["head", "grep", "sort"]);
	expect(await projects(page)).toStrictEqual(["davloom"]);
	await expect(page.getByText("so grep only saw 3.")).toBeVisible();
});

test("PIPE-12 a result cut short by the order says so", async ({ page }) => {
	await open(page, "/?p=head.4-grep.study-sort.recent");
	await expect(page.getByRole("region", { name: "Projects" }).getByRole("status")).toHaveText(
		"2 of 7 projects head ran before grep, so grep only saw 4.",
	);
});

test("what is below stays when the projects change", async ({ page }) => {
	await open(page);
	// Not the year, which gets shorter by itself where there is no WebGPU.
	const heights = () =>
		page
			.locator("main > div")
			.evaluateAll((parts) => parts.slice(-2).map((part) => part.getBoundingClientRect().height));
	const before = await heights();
	expect(Math.min(...before)).toBeGreaterThan(200);
	await page.getByLabel("Keep projects about").selectOption("infra");
	await expect(page).toHaveURL(/grep\.infra/u);
	await page.waitForTimeout(500);
	expect(await heights()).toStrictEqual(before);
});

test("many quick changes end in a consistent page", async ({ page }) => {
	await open(page);
	await command(page, "grep").focus();
	for (const key of [
		"ArrowRight",
		"ArrowRight",
		"ArrowLeft",
		"ArrowRight",
		"ArrowLeft",
		"ArrowLeft",
	]) {
		await page.keyboard.press(key);
	}
	await expect.poll(() => order(page)).toStrictEqual(["grep", "sort", "head"]);
	expect(await projects(page)).toHaveLength(4);
});

test("PIPE-13 one press shows every project, and one more goes back", async ({ page }) => {
	await open(page, "/?p=sort.name-grep.ai-head.2");
	const rows = page.getByRole("region", { name: "Projects" }).getByRole("listitem");
	const all = 7;
	await expect(rows).toHaveCount(2);
	await page.getByRole("button", { name: "Show all" }).click();
	await expect(rows).toHaveCount(all);
	await expect(page).toHaveURL(/p=sort\.name-grep\.all-head\.8/u);
	const fewer = page.getByRole("button", { name: "Show fewer" });
	await expect(fewer).toBeFocused();
	await fewer.press("Enter");
	await expect(rows).toHaveCount(4);
	await expect(page).toHaveURL(/p=sort\.name-grep\.all-head\.4/u);
});
