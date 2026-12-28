import type { Page } from "@playwright/test";
import sharp from "sharp";

import { expect, open, test } from "./setup.ts";

const MINE = "**/api/spectrum/mine";
const LEFT = "Yours is up there. Pick another to change it";

const band = (page: Page) => page.locator("#light").getByRole("slider");
const leaveIt = (page: Page) => page.getByRole("button", { name: "Leave this colour" });

test.beforeEach(async ({ page }) => {
	await open(page);
	await band(page).scrollIntoViewIfNeeded();
	await expect(page.getByText("12 visitors so far")).toBeVisible();
});

test("LIGHT-01 a colour is picked, left and confirmed", async ({ page }) => {
	const sent: unknown[] = [];
	await page.route(MINE, async (route) => {
		sent.push(route.request().postDataJSON());
		await route.fulfill({ json: { total: 4, counts: [{ nm: 589, count: 4 }] } });
	});
	await band(page).fill("589");
	await expect(band(page)).toHaveAttribute("aria-valuetext", "yellow");
	await leaveIt(page).click();
	await expect(page.getByText(LEFT)).toBeVisible();
	await expect(leaveIt(page)).toHaveAttribute("aria-disabled", "true");
	await leaveIt(page).click({ force: true });
	expect(sent).toStrictEqual([{ nm: 589 }]);
});

test("LIGHT-07 a failure is said out loud, and trying again works", async ({ page }) => {
	let turn = 0;
	await page.route(MINE, async (route) => {
		turn += 1;
		await (turn === 1
			? route.abort("connectionreset")
			: route.fulfill({ json: { total: 4, counts: [{ nm: 586, count: 4 }] } }));
	});
	const leave = leaveIt(page);
	await leave.click();
	await expect(page.getByRole("status").filter({ hasText: "That did not save" })).toBeVisible();
	await leave.click();
	await expect(page.getByText(LEFT)).toBeVisible();
});

test("LIGHT-04 a visitor who is too fast is asked to wait", async ({ page }) => {
	await page.route(MINE, (route) =>
		route.fulfill({
			status: 429,
			contentType: "application/problem+json",
			json: { type: "about:blank", title: "Too many requests", status: 429 },
		}),
	);
	await leaveIt(page).click();
	await expect(page.getByText("Wait a minute and try again")).toBeVisible();
});

test("LIGHT-09 after a lost answer the page does not claim that the old light is still there", async ({
	page,
}) => {
	let turn = 0;
	await page.route(MINE, async (route) => {
		turn += 1;
		await (turn === 2
			? route.abort("connectionreset")
			: route.fulfill({ json: { total: 4, counts: [{ nm: 500, count: 4 }] } }));
	});
	const slider = band(page);
	await slider.fill("500");
	await leaveIt(page).click();
	await expect(page.getByText(LEFT)).toBeVisible();
	await slider.fill("510");
	await leaveIt(page).click();
	await expect(page.getByText("That did not save.")).toBeVisible();
	await slider.fill("500");
	await expect(page.getByText(LEFT)).toBeHidden();
	await leaveIt(page).click();
	await expect(page.getByText(LEFT)).toBeVisible();
});

test("the slider works from the keyboard and stops at the ends of visible light", async ({
	page,
}) => {
	const slider = band(page);
	await slider.focus();
	await page.keyboard.press("ArrowRight");
	await expect(slider).toHaveValue("587");
	await page.keyboard.press("Home");
	await expect(slider).toHaveValue("380");
	await page.keyboard.press("End");
	await expect(slider).toHaveValue("700");
});

test("a finger can use the whole band, also where a slider only listens on its thumb", async ({
	browser,
}) => {
	const context = await browser.newContext({
		viewport: { width: 390, height: 844 },
		hasTouch: true,
		isMobile: true,
	});
	const page = await context.newPage();
	await open(page);
	// The code of the band comes by itself, before anybody gets there.
	await expect
		.poll(() =>
			page.evaluate(
				() =>
					performance.getEntriesByType("resource").filter(({ name }) => name.includes("/below-"))
						.length,
			),
		)
		.toBeGreaterThan(1);
	const slider = band(page);
	await slider.scrollIntoViewIfNeeded();
	await expect(slider).toHaveValue("586");
	await expect
		.poll(() =>
			slider.evaluate((element) =>
				Object.keys(element).some((key) => key.startsWith("__reactProps")),
			),
		)
		.toBe(true);
	// As on an iPhone, where the browser itself does nothing here.
	await slider.evaluate((element) => {
		element.addEventListener("touchstart", (event) => {
			event.preventDefault();
		});
	});
	const { x, y, width, height } = (await slider.boundingBox())!;
	for (const [part, nm] of [
		[0, "380"],
		[0.5, "540"],
	] as const) {
		await page.touchscreen.tap(x + 22 + part * (width - 44), y + height / 2);
		await expect(slider).toHaveValue(nm);
	}
	await context.close();
});

test("an iPhone, which paints a slider's thumb white, shows a line of light there", async ({
	page,
}) => {
	const slider = band(page);
	await slider.scrollIntoViewIfNeeded();
	// What the browser of an iPhone brings along, under everything that the site says itself.
	await page.evaluate(() => {
		document.styleSheets[0]!.insertRule(
			`@layer iphone { input[type="range"]::-webkit-slider-thumb {
				background-color: white; box-shadow: 0 6px 13px red, 0 0 4px red;
			} }`,
			0,
		);
	});
	const box = (await slider.boundingBox())!;
	const middle = box.x + 22 + ((586 - 380) / (700 - 380)) * (box.width - 44);
	// Inside the thumb, beside the line.
	const shot = await page.screenshot({
		clip: { x: middle + 14, y: box.y + box.height * 0.3, width: 6, height: 40 },
	});
	const { channels } = await sharp(shot).stats();
	expect(Math.max(...channels.map(({ mean }) => mean))).toBeLessThan(120);
});
