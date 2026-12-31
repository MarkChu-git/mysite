/** The card with the projects. */
import { AxeBuilder } from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";

import { expect, open, openProjects, test } from "./setup.ts";

/** Whether the light in a drawing runs. */
const motion = (card: Locator) =>
	card
		.locator("svg path[pathLength]")
		.first()
		.evaluate((path) => getComputedStyle(path).animationPlayState);

test("WALL-01 every project has a drawing of its own, a line about it and a link", async ({
	page,
}) => {
	await open(page);
	const cards = page.locator("#projects li a");
	const all = await cards.evaluateAll((links) =>
		links.map((link) => ({
			href: link.getAttribute("href") ?? "",
			drawing: link.querySelector("svg")?.innerHTML ?? "",
			texts: [...link.children].map(({ textContent }) => textContent.trim()).filter(Boolean),
		})),
	);
	expect(all.length).toBe(4);
	expect(new Set(all.map(({ drawing }) => drawing)).size).toBe(all.length);
	for (const { href, drawing, texts } of all) {
		expect(href).toMatch(/^https:\/\/(?:github\.com\/MarkChu-git\/[\w-]+|demo\.ontask\.my)$/u);
		expect(drawing.length).toBeGreaterThan(300);
		expect(texts, href).toHaveLength(2);
		expect(texts.join(" ").length, href).toBeLessThan(80);
	}
});

test("WALL-02 only the drawing that is looked at moves", async ({ page, isMobile }) => {
	await open(page);
	await openProjects(page);
	const [first, second] = [
		page.locator("#projects li a").first(),
		page.locator("#projects li a").nth(1),
	];
	await page.mouse.move(2, 2);
	// Where nothing can be pointed at, nobody can say what they look at.
	const still = isMobile ? "running" : "paused";
	expect(await motion(first)).toBe(still);
	await first.hover();
	expect(await motion(first)).toBe("running");
	expect(await motion(second)).toBe(still);
	await page.emulateMedia({ reducedMotion: "reduce" });
	expect(await motion(first)).toBe("paused");
	expect(await motion(second)).toBe("paused");
});

for (const [width, height] of [
	[1440, 900],
	[1280, 720],
	[390, 844],
	[360, 740],
] as const) {
	test(`WALL-03 all projects are in sight at ${width} by ${height}`, async ({ page }) => {
		await page.setViewportSize({ width, height });
		await open(page);
		await openProjects(page);
		for (const card of await page.locator("#projects li a").all()) {
			await expect(card).toBeInViewport({ ratio: 1 });
		}
		expect(
			await page
				.locator("#projects ul")
				.evaluate((list) => list.parentElement!.scrollHeight - list.parentElement!.clientHeight),
		).toBeLessThanOrEqual(0);
	});
}

test("WALL-03 in a low window the card scrolls, and the focus brings each project into view", async ({
	page,
}) => {
	await page.setViewportSize({ width: 740, height: 360 });
	await open(page);
	await openProjects(page);
	await expect(page.getByRole("button", { name: "Close" })).toBeInViewport({ ratio: 1 });
	for (const card of await page.locator("#projects li a").all()) {
		await card.focus();
		await expect(card).toBeInViewport({ ratio: 0.99 });
	}
});

/** Opens and closes the card in every way there is. */
const opensAndCloses = async (page: Page) => {
	const card = page.locator("#projects");
	const ways = {
		"in the text": page.getByRole("main").getByRole("button", { name: "build things" }),
		"in the bar": page.getByRole("banner").getByRole("button", { name: "Projects" }),
	};
	await expect(card).toBeHidden();
	for (const [place, button] of Object.entries(ways)) {
		for (const close of [
			() => page.keyboard.press("Escape"),
			() => page.getByRole("button", { name: "Close" }).click(),
			() => page.mouse.click(3, 3),
		]) {
			const before = await page.evaluate(() => scrollY);
			await button.click();
			await expect(card, place).toBeVisible();
			await expect(card).toHaveCSS("opacity", "1");
			await close();
			await expect(card, place).toBeHidden();
			await expect(button).toBeFocused();
			expect(await page.evaluate(() => scrollY)).toBe(before);
		}
	}
};

test("WALL-04 the card opens from the text and the bar, and closes in every usual way", async ({
	page,
}) => {
	await open(page);
	await opensAndCloses(page);
});

test("WALL-04 the card also opens where buttons know no commands", async ({ page }) => {
	await page.addInitScript(() => {
		Reflect.deleteProperty(HTMLButtonElement.prototype, "commandForElement");
		Reflect.deleteProperty(HTMLButtonElement.prototype, "command");
		// The browser behind this still knows them.
		addEventListener(
			"command",
			(event) => {
				event.preventDefault();
			},
			{ capture: true },
		);
	});
	await open(page);
	await opensAndCloses(page);
});

test("WALL-04 the card shows and closes where the browser knows neither `:open` nor `closedby`", async ({
	page,
}) => {
	await open(page);
	// As in Safari before 26.5 and 27.3, which drop what they do not know.
	await page.evaluate(() => {
		for (const { cssRules } of document.styleSheets) {
			const drop = (rules: CSSRuleList, owner: CSSStyleSheet | CSSGroupingRule) => {
				for (let index = rules.length - 1; index >= 0; index -= 1) {
					const rule = rules[index]!;
					if (rule instanceof CSSStyleRule && /:open\b/u.test(rule.selectorText)) {
						owner.deleteRule(index);
					} else if (rule instanceof CSSGroupingRule) {
						drop(rule.cssRules, rule);
					}
				}
			};
			drop(cssRules, cssRules[0]!.parentStyleSheet!);
		}
		for (const dialog of document.querySelectorAll("dialog")) {
			dialog.removeAttribute("closedby");
		}
	});
	await openProjects(page);
	// A press that slips off the card leaves it open.
	const box = (await page.locator("#projects").boundingBox())!;
	await page.mouse.move(box.x + 40, box.y + 20);
	await page.mouse.down();
	await page.mouse.move(3, 3);
	await page.mouse.up();
	await expect(page.locator("#projects")).toBeVisible();
	await page.mouse.click(3, 3);
	await expect(page.locator("#projects")).toBeHidden();
	await page.getByRole("button", { name: "Monash University" }).click();
	await expect(page.locator("#student")).toHaveCSS("opacity", "1");
});

test("WALL-04 the card is accessible", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await open(page);
	await openProjects(page);
	const { violations } = await new AxeBuilder({ page }).analyze();
	expect(violations).toStrictEqual([]);
});

test("WALL-05 the card opens and closes without scripts", async ({ browser }) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	const page = await context.newPage();
	await page.goto("/");
	const card = page.locator("#projects");
	await page.getByRole("main").getByRole("button", { name: "build things" }).click();
	await expect(card).toBeVisible();
	await page.getByRole("button", { name: "Close" }).click();
	await expect(card).toBeHidden();
	await context.close();
});
