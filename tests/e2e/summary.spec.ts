/** The paragraph that opens the page, and the words in it that can be played with. */
import type { Page } from "@playwright/test";

import { expect, open, openProjects, test } from "./setup.ts";

const words = (page: Page, name: string) =>
	page.locator("main section").first().getByRole("link", { name });
const opened = (page: Page) => page.locator(":popover-open");

for (const [path, last] of [
	["/", "say hello"],
	["/zh", "打个招呼"],
] as const) {
	test(`SUM-01 ${path} opens with one paragraph and nothing else`, async ({ page }) => {
		await open(page, path);
		await expect(page.locator("main section").first().locator("div").first()).toBeInViewport({
			ratio: 1,
		});
		await expect(page.getByRole("button", { name: last })).toBeInViewport({ ratio: 1 });
		for (const later of ["h1", "dialog a", "main ol button", "#year"]) {
			await expect(page.locator(later).first()).not.toBeInViewport();
		}
	});
}

test("SUM-03 the text names no project, and has one way to all of them", async ({ page }) => {
	await open(page);
	const text = page.locator("main section").first();
	await expect(text).not.toContainText(/typesafe|OnTrack|davloom|OnTask/iu);
	await expect(text.getByRole("link")).toHaveCount(3);
	await openProjects(page);
	await expect(page.getByRole("dialog", { name: "Projects" })).toBeVisible();
});

test.describe("the student card", () => {
	const student = (page: Page) => page.getByRole("dialog", { name: /^Student card/u });
	const university = (page: Page) => page.getByRole("button", { name: "Monash University" });

	// Fewer dots, because the machines that run the tests draw without a graphics card.
	test.use({ deviceScaleFactor: 1 });

	const ways = {
		"by Escape": (page: Page) => page.keyboard.press("Escape"),
		"by its button": (page: Page) => student(page).getByRole("button", { name: "Close" }).click(),
		"by a press next to it": (page: Page) => page.mouse.click(8, page.viewportSize()!.height - 8),
	};
	for (const [way, putAway] of Object.entries(ways)) {
		test(`SUM-04 drops in on its lanyard, stays when pressed, and is put away ${way}`, async ({
			page,
		}) => {
			await open(page);
			await expect(page.locator("#student canvas")).toHaveCount(0);
			await university(page).click();
			const canvas = student(page).locator("canvas");
			await expect(canvas).toBeVisible();
			const { width, height } = page.viewportSize()!;
			// The fall and the first swings are too wild to aim at. Near the ring, the card moves least.
			await page.waitForTimeout(2500);
			await expect
				.poll(
					async () => {
						await page.mouse.move(width / 2, height * (width < 600 ? 0.33 : 0.5));
						return canvas.evaluate((element) => element.style.cursor);
					},
					{ timeout: 30_000 },
				)
				.toBe("grab");
			await page.mouse.down();
			await page.mouse.up();
			await expect(page.locator("#student[open]")).toBeVisible();
			await putAway(page);
			await expect(student(page)).toBeHidden();
			await expect(university(page)).toBeFocused();
			// Nothing goes on drawing behind the page.
			await expect(page.locator("#student canvas")).toHaveCount(0);
		});
	}

	for (const lack of ["WebGL", "a graphics card"]) {
		test(`SUM-04 is a picture without ${lack}`, async ({ page }) => {
			await page.addInitScript((hasSlowWebGl) => {
				const { getContext } = HTMLCanvasElement.prototype;
				HTMLCanvasElement.prototype.getContext = function get(
					this: HTMLCanvasElement,
					kind: string,
					options?: WebGLContextAttributes,
				) {
					return hasSlowWebGl && options?.failIfMajorPerformanceCaveat !== true
						? getContext.call(this, kind, options)
						: null;
				} as typeof getContext;
			}, lack !== "WebGL");
			await open(page);
			await university(page).click();
			const picture = student(page).locator("img");
			await expect(picture).toBeInViewport({ ratio: 1 });
			await expect
				.poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth))
				.toBeGreaterThan(700);
			await page.mouse.click(12, 400);
			await expect(student(page)).toBeHidden();
		});
	}

	test("SUM-04 is a picture without scripts", async ({ browser }) => {
		const context = await browser.newContext({ javaScriptEnabled: false });
		const page = await context.newPage();
		await page.goto("/");
		await university(page).click();
		await expect(student(page).locator("img")).toBeVisible();
		await context.close();
	});
});

test("SUM-05 the small year reads out a week, and leads to the whole one", async ({ page }) => {
	await open(page);
	const link = words(page, "This is what a year of it looks like");
	const bars = link.locator("svg");
	await bars.hover({ position: { x: 3, y: 20 } });
	const first = await opened(page).textContent();
	expect(first).toMatch(/^\d+ things in the week of \w/u);
	await bars.hover({ position: { x: 60, y: 20 } });
	await expect(opened(page)).not.toHaveText(first ?? "");
	await page.mouse.move(2, 2);
	await expect(opened(page)).toHaveCount(0);
	await link.click();
	await expect(page).toHaveURL(/#year$/u);
	await expect(page.locator("#year")).toBeInViewport();
});

test("SUM-06 a colour picked in the text lights the page, and is the one to leave", async ({
	page,
}) => {
	await open(page);
	const small = page.getByRole("main").getByRole("slider").first();
	const light = () =>
		page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--light"));
	const before = await light();
	await small.focus();
	await page.keyboard.press("Home");
	await expect(small).toHaveAttribute("aria-valuetext", "violet");
	await expect.poll(light).not.toBe(before);
	const large = page.locator("#light").getByRole("slider");
	await large.scrollIntoViewIfNeeded();
	await expect(large).toHaveValue("380");
	await large.fill("640");
	await expect(small).toHaveAttribute("aria-valuetext", "red");
	// The drawings take the same light.
	const drawn = page.locator("#projects circle").nth(2);
	const drawnIn = () => drawn.evaluate((dot) => getComputedStyle(dot).fill);
	const red = await drawnIn();
	await large.fill("532");
	await expect.poll(drawnIn).not.toBe(red);
});

test.describe("SUM-07 saying hello", () => {
	const fakeClipboard = (page: Page, works: boolean) =>
		page.addInitScript((isAllowed) => {
			const said: string[] = [];
			Object.assign(globalThis, { said });
			Object.defineProperty(navigator, "clipboard", {
				value: {
					writeText: (text: string) => {
						said.push(text);
						return isAllowed ? Promise.resolve() : Promise.reject(new Error("not allowed"));
					},
				},
			});
			navigation.addEventListener("navigate", ({ destination }) => {
				said.push(destination.url);
			});
		}, works);
	const said = (page: Page) =>
		page.evaluate(() => (globalThis as unknown as { said: string[] }).said);

	test("SUM-07 copies the address and says so for a moment", async ({ page }) => {
		await fakeClipboard(page, true);
		await open(page);
		await page.getByRole("button", { name: "say hello" }).click();
		await expect(opened(page)).toHaveText("hello@mail.markchu.work is copied");
		expect(await said(page)).toContain("hello@mail.markchu.work");
		expect(await said(page)).not.toContain("mailto:hello@mail.markchu.work");
		await expect(opened(page)).toHaveCount(0);
	});

	test("SUM-07 writes a letter where copying is not allowed", async ({ page }) => {
		await fakeClipboard(page, false);
		await open(page);
		await page.getByRole("button", { name: "say hello" }).click();
		await expect.poll(() => said(page)).toContain("mailto:hello@mail.markchu.work");
		await expect(opened(page)).toHaveCount(0);
	});
});
