/**
 * The student card as a thing in three dimensions. Machines without a graphics card draw it on the
 * processor, so these tests run one at a time. A blocked script or an error in the browser fails
 * them, too.
 */
import type { Page } from "@playwright/test";

import { expect, open, test } from "./setup.ts";

const student = (page: Page) => page.getByRole("dialog", { name: /^Student card/u });

const ways = {
	"by Escape": (page: Page) => page.keyboard.press("Escape"),
	"by its button": (page: Page) => student(page).getByRole("button", { name: "Close" }).click(),
	"by a press next to it": (page: Page) => page.mouse.click(8, page.viewportSize()!.height - 8),
};

for (const [device, viewport] of Object.entries({
	"a computer": { width: 960, height: 600 },
	"a phone": { width: 412, height: 839 },
})) {
	test.describe(`on ${device}`, () => {
		test.use({ viewport });

		for (const [way, putAway] of Object.entries(ways)) {
			test(`SUM-04 the card drops in on its lanyard, stays when pressed, and is put away ${way}`, async ({
				page,
			}) => {
				await open(page);
				await expect(page.locator("#student canvas")).toHaveCount(0);
				const university = page.getByRole("button", { name: "Monash University" });
				await university.click();
				const canvas = student(page).locator("canvas");
				await expect(canvas).toBeVisible({ timeout: 40_000 });
				// The card swings before it hangs still. Near the ring, it moves least.
				const { width, height } = viewport;
				let still = 0;
				await expect
					.poll(
						async () => {
							await page.mouse.move(width / 2, height * (width < 600 ? 0.33 : 0.5));
							const cursor = await canvas.evaluate((element) => element.style.cursor);
							still = cursor === "grab" ? still + 1 : 0;
							return still;
						},
						{ timeout: 60_000, intervals: [250] },
					)
					.toBeGreaterThan(6);
				await page.mouse.down();
				await page.mouse.up();
				await expect(page.locator("#student[open]")).toBeVisible();
				await putAway(page);
				await expect(student(page)).toBeHidden();
				await expect(university).toBeFocused();
				// Nothing goes on drawing behind the page.
				await expect(page.locator("#student canvas")).toHaveCount(0);
			});
		}
	});
}

test("SUM-04 a press where the card was a moment ago does not put it away", async ({ page }) => {
	test.setTimeout(120_000);
	await open(page);
	await page.getByRole("button", { name: "Monash University" }).click();
	const canvas = student(page).locator("canvas");
	await expect(canvas).toBeVisible({ timeout: 40_000 });
	await page.mouse.move(8, page.viewportSize()!.height - 8);
	// The card has swung away since the pointer last moved.
	await canvas.evaluate((element) => {
		element.style.cursor = "grab";
	});
	await page.mouse.down();
	await page.mouse.up();
	await expect(page.locator("#student[open]")).toBeVisible();
	await ways["by a press next to it"](page);
	await expect(student(page)).toBeHidden();
});
