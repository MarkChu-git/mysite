/**
 * Spoils the page and expects the browser checks to notice. A check that never fails proves
 * nothing.
 */
import AxeBuilder from "@axe-core/playwright";

import { expect, open, test, visitAll } from "./setup.ts";

const spoil = (page: Parameters<typeof open>[0], css: string) =>
	page.evaluate((text) => {
		const sheet = new CSSStyleSheet();
		sheet.replaceSync(text);
		document.adoptedStyleSheets.push(sheet);
	}, css);

test("SHIP-03 axe finds text that is too dark, and a button without a name", async ({ page }) => {
	await open(page);
	await spoil(page, "main section:first-of-type div { color: #333 !important }");
	await page.evaluate(() => {
		document.querySelector("main")!.appendChild(document.createElement("button"));
	});
	const { violations } = await new AxeBuilder({ page }).analyze();
	expect(violations.map(({ id }) => id)).toEqual(
		expect.arrayContaining(["color-contrast", "button-name"]),
	);
});

test("SHIP-03 the picture check finds a colour that has no business on the page", async ({ page }, {
	config,
}) => {
	// This run makes the pictures that others are compared with, and must not take the spoilt one.
	if (config.updateSnapshots === "all") {
		return;
	}
	await page.emulateMedia({ reducedMotion: "reduce" });
	await open(page);
	await visitAll(page);
	await spoil(page, "body { background: #141c38 !important }");
	await expect(
		expect(page).toHaveScreenshot("home.png", { fullPage: true, timeout: 5000 }),
	).rejects.toThrow(/are different/u);
});

test("SHIP-03 the policy stops a script that someone put into the page", async ({
	page,
	problems,
}) => {
	await open(page);
	await page.evaluate(() => {
		const script = document.createElement("div");
		script.innerHTML = "<img src='x:' onerror='globalThis.hacked = true'>";
		document.body.appendChild(script);
	});
	await expect.poll(() => problems.length).toBeGreaterThan(0);
	expect(problems.join("\n")).toMatch(/Content Security Policy/u);
	expect(await page.evaluate(() => "hacked" in globalThis)).toBe(false);
	problems.length = 0;
});

test("SHIP-03 an error in the page fails its test", async ({ page, problems }) => {
	await open(page);
	await page.evaluate(() => {
		setTimeout(() => {
			throw new Error("planted");
		}, 0);
	});
	await expect.poll(() => problems).toStrictEqual(["Error: planted"]);
	problems.length = 0;
});
