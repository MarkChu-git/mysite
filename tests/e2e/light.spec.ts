import { expect, open, test } from "./setup.ts";

const MINE = "**/api/spectrum/mine";

test.beforeEach(async ({ page }) => {
	await open(page);
	await page.getByRole("slider").scrollIntoViewIfNeeded();
	await expect(page.getByText("12 visitors so far.")).toBeVisible();
});

test("LIGHT-01 a wavelength is picked, left and confirmed", async ({ page }) => {
	const sent: unknown[] = [];
	await page.route(MINE, async (route) => {
		sent.push(route.request().postDataJSON());
		await route.fulfill({ json: { total: 4, counts: [{ nm: 589, count: 4 }] } });
	});
	await page.getByRole("slider").fill("589");
	await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", "589 nm");
	await page.getByRole("button", { name: "Leave 589 nm" }).click();
	await expect(page.getByText("Your 589 nm is up there.")).toBeVisible();
	await expect(page.getByRole("button", { name: "Leave 589 nm" })).toHaveAttribute(
		"aria-disabled",
		"true",
	);
	await page.getByRole("button", { name: "Leave 589 nm" }).click({ force: true });
	expect(sent).toStrictEqual([{ nm: 589 }]);
});

test("LIGHT-07 a failure is said out loud, and trying again works", async ({ page }) => {
	let turn = 0;
	await page.route(MINE, async (route) => {
		turn += 1;
		await (turn === 1
			? route.abort("connectionreset")
			: route.fulfill({ json: { total: 4, counts: [{ nm: 532, count: 4 }] } }));
	});
	const leave = page.getByRole("button", { name: "Leave 532 nm" });
	await leave.click();
	await expect(page.getByRole("status").filter({ hasText: "That did not save" })).toBeVisible();
	await leave.click();
	await expect(page.getByText("Your 532 nm is up there.")).toBeVisible();
});

test("LIGHT-04 a visitor who is too fast is asked to wait", async ({ page }) => {
	await page.route(MINE, (route) =>
		route.fulfill({
			status: 429,
			contentType: "application/problem+json",
			json: { type: "about:blank", title: "Too many requests", status: 429 },
		}),
	);
	await page.getByRole("button", { name: "Leave 532 nm" }).click();
	await expect(page.getByText("Wait a minute and try again.")).toBeVisible();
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
	const slider = page.getByRole("slider");
	await slider.fill("500");
	await page.getByRole("button", { name: "Leave 500 nm" }).click();
	await expect(page.getByText("Your 500 nm is up there.")).toBeVisible();
	await slider.fill("510");
	await page.getByRole("button", { name: "Leave 510 nm" }).click();
	await expect(page.getByText("That did not save.")).toBeVisible();
	await slider.fill("500");
	await expect(page.getByText("Your 500 nm is up there.")).toBeHidden();
	await page.getByRole("button", { name: "Leave 500 nm" }).click();
	await expect(page.getByText("Your 500 nm is up there.")).toBeVisible();
});

test("the slider works from the keyboard and stops at the ends of visible light", async ({
	page,
}) => {
	const slider = page.getByRole("slider");
	await slider.focus();
	await page.keyboard.press("ArrowRight");
	await expect(slider).toHaveValue("533");
	await page.keyboard.press("Home");
	await expect(slider).toHaveValue("380");
	await page.keyboard.press("End");
	await expect(slider).toHaveValue("700");
});
