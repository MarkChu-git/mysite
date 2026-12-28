/** The lines of days, and what a visitor can ask them. */
import type { Page } from "@playwright/test";

import { activeDays, YEAR_DAYS, type Contributions } from "../../src/domain/contributions.ts";
import { expect, open, test, visitAll } from "./setup.ts";

/** Opens the page at the finished lines, and knows where each day is in the window. */
const openDays = async (page: Page) => {
	await open(page);
	await visitAll(page);
	await page.getByRole("banner").getByRole("link", { name: "Days" }).click();
	await expect(page).toHaveURL(/#days$/u);
	const answer = await page.request.get("/api/history");
	const days = activeDays((await answer.json()) as Contributions);
	const slider = page.locator("#days").getByRole("slider");
	const box = (await slider.locator("..").boundingBox())!;
	const { width, height } = page.viewportSize()!;
	const rows = days.at(-1)!.row + 1;
	const at = ({ day, row }: (typeof days)[number]): readonly [number, number] => {
		const along = (day + 0.5) / YEAR_DAYS;
		const across = (row + 0.5) / rows;
		return width <= height
			? [box.x + across * box.width, box.y + along * box.height]
			: [box.x + along * box.width, box.y + across * box.height];
	};
	return { days, at, slider, link: page.locator("#days a") };
};
const says = (date: string, count: number) =>
	`${count} ${count === 1 ? "thing" : "things"} on ${new Intl.DateTimeFormat("en", {
		day: "numeric",
		month: "long",
		year: "numeric",
		timeZone: "UTC",
	})
		.format(new Date(date))
		.replaceAll(" ", "\u00A0")}`;

test("GRAIN-16 a press on a day says what it had, and leads to its neighbours and its list", async ({
	page,
	isMobile,
}) => {
	const { days, at, link } = await openDays(page);
	const part = page.locator("#days");
	for (const index of [0, Math.floor(days.length / 2), days.length - 1]) {
		const { date, count } = days[index]!;
		const place = at(days[index]!);
		await (isMobile ? page.touchscreen.tap(...place) : page.mouse.click(...place));
		await expect(part.getByText(says(date, count), { exact: true })).toBeInViewport({ ratio: 1 });
		await expect(link).toBeInViewport({ ratio: 1 });
		await expect(link).toHaveAttribute(
			"href",
			`https://github.com/MarkChu-git?tab=overview&from=${date}&to=${date}`,
		);
	}
	const before = days.at(-2)!;
	await part.getByRole("button", { name: "The day before with something on it" }).click();
	await expect(part.getByText(says(before.date, before.count), { exact: true })).toBeVisible();
	await part.getByRole("button", { name: "The next day with something on it" }).click();
	await expect(part.getByText(says(days.at(-1)!.date, days.at(-1)!.count))).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(link).toHaveCount(0);
	await page.mouse.click(...at(days[0]!));
	await expect(link).toHaveCount(1);
	await part.getByRole("heading").click({ force: true, position: { x: 4, y: 4 } });
	await expect(link).toHaveCount(0);
});

test("GRAIN-16 a mouse reads the days as it goes over them", async ({ page }) => {
	const { days, at, link } = await openDays(page);
	const part = page.locator("#days");
	for (const index of [3, days.length - 4]) {
		const { date, count } = days[index]!;
		await page.mouse.move(...at(days[index]!));
		await expect(part.getByText(says(date, count), { exact: true })).toBeVisible();
		await expect(link).toHaveCount(0);
	}
	await page.mouse.move(3, 3);
	await expect(part.getByText(/^\d+ things? on/u)).toHaveCount(0);
});

test("GRAIN-16 the keyboard goes from day to day", async ({ page }) => {
	const { days, slider, link } = await openDays(page);
	await slider.focus();
	await page.keyboard.press("ArrowLeft");
	const { date, count } = days.at(-2)!;
	await expect(slider).toHaveAttribute("aria-valuetext", says(date, count));
	await page.keyboard.press("Home");
	await expect(slider).toHaveAttribute("aria-valuetext", says(days[0]!.date, days[0]!.count));
	await expect(link).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(link).toHaveCount(0);
});
