import { gzipSync } from "node:zlib";

import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { expect, open, test, visitAll } from "./setup.ts";

const LANGUAGES = [
	{ path: "/", lang: "en", other: "/zh", intro: "I build tools for agents" },
	{ path: "/zh", lang: "zh", other: "/", intro: "我做工具，给 agent 用" },
] as const;

const overflow = (page: Page) =>
	page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const { path, lang, other, intro } of LANGUAGES) {
	test.describe(`in ${lang}`, () => {
		test("STAGE-01 the name and the introduction are there without scripts", async ({
			browser,
		}) => {
			const context = await browser.newContext({ javaScriptEnabled: false });
			const page = await context.newPage();
			await page.goto(path);
			await expect(page.getByRole("heading", { level: 1, name: "Mark Chu" })).toBeVisible();
			await expect(page.getByText(intro)).toBeVisible();
			await context.close();
		});

		test("SHELL-01 says its language and points to the other one", async ({ page, baseURL }) => {
			await page.goto(path);
			await expect(page.locator("html")).toHaveAttribute("lang", lang);
			const alternates = await page
				.locator('link[rel="alternate"]')
				.evaluateAll((links) =>
					links.map((link) => [link.getAttribute("hreflang"), link.getAttribute("href")]),
				);
			expect(alternates).toStrictEqual([
				["en", "https://markchu.work/"],
				["zh", "https://markchu.work/zh"],
				["x-default", "https://markchu.work/"],
			]);
			await page.locator(`header a[hreflang]`).click();
			await expect(page).toHaveURL(new URL(other, baseURL).href);
		});

		test("SHELL-04 has no accessibility faults that axe can find", async ({ page }) => {
			await open(page, path);
			await visitAll(page);
			const { violations } = await new AxeBuilder({ page })
				.withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
				.analyze();
			expect(violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)])).toStrictEqual(
				[],
			);
		});

		test("SHELL-11 has what a shared link needs", async ({ page, request }) => {
			await page.goto(path);
			const meta = (name: string) =>
				page.locator(`meta[property="${name}"], meta[name="${name}"]`).getAttribute("content");
			expect((await meta("description"))?.length).toBeGreaterThan(20);
			expect(await meta("og:title")).toBe("Mark Chu");
			expect(await meta("twitter:card")).toBe("summary_large_image");
			expect(await page.locator('link[rel="canonical"]').getAttribute("href")).toBe(
				`https://markchu.work${path}`,
			);
			const picture = await request.get(new URL((await meta("og:image")) ?? "").pathname);
			expect(picture.headers()["content-type"]).toBe("image/jpeg");
			expect((await picture.body()).length).toBeLessThan(300_000);
			const person = JSON.parse(
				(await page.locator('script[type="application/ld+json"]').textContent()) ?? "",
			);
			expect(person).toMatchObject({ "@type": "Person", name: "Mark Chu" });
		});

		test("SHELL-12 a page that does not exist leads home", async ({ page }) => {
			const response = await page.goto(`${path === "/" ? "" : path}/no/such/page`);
			expect(response?.status()).toBe(404);
			await page.getByRole("main").getByRole("link").click();
			await expect(page.getByRole("heading", { level: 1, name: "Mark Chu" })).toBeVisible();
			await expect(page.locator("html")).toHaveAttribute("lang", lang);
		});

		test("reads well to a screen reader", async ({ page }) => {
			await open(page, path);
			await visitAll(page);
			await expect(page.getByText("Newest")).toBeAttached();
			await expect(page.locator("body")).toMatchAriaSnapshot({ name: `${lang}.aria.yml` });
		});
	});
}

test("SHELL-03 changing the language keeps the pipeline", async ({ page }) => {
	await open(page);
	await page.getByLabel("Keep projects about").selectOption("ai");
	await page.getByRole("link", { name: "中文" }).click();
	await expect(page).toHaveURL(/\/zh\?p=grep\.ai-sort\.recent-head\.4$/u);
	await expect(page.locator("select").first()).toHaveValue("ai");
});

test("SHELL-05 Tab reaches everything, in the order of the page, and shows where it is", async ({
	page,
}) => {
	await open(page);
	await visitAll(page);
	const all = await page.locator("a[href], button, select, input").count();
	const seen: string[] = [];
	let lastTop = -1;
	for (let turn = 0; turn < all; turn += 1) {
		await page.keyboard.press("Tab");
		const now = await page.evaluate(() => {
			const element = document.activeElement!;
			const style = getComputedStyle(element);
			// The slider covers the whole spectrum, so its knob shows the focus.
			const knob = element.matches("[type=range]") && element.nextElementSibling?.lastElementChild;
			const hasRing = knob instanceof Element && getComputedStyle(knob).boxShadow.includes("6px");
			const box = element.getBoundingClientRect();
			return {
				name: element.outerHTML.slice(0, 80),
				isMarked:
					hasRing || (style.outlineStyle !== "none" && Number.parseFloat(style.outlineWidth) >= 2),
				isOnScreen: box.bottom > 0 && box.top < innerHeight && box.width > 0,
				top: box.top + scrollY,
			};
		});
		expect(now.isMarked, `${now.name} shows no focus`).toBe(true);
		expect(now.isOnScreen, `${now.name} is out of sight`).toBe(true);
		if (turn > 0) {
			expect(now.top, `${now.name} comes too early`).toBeGreaterThan(lastTop - 120);
		}
		lastTop = now.top;
		seen.push(now.name);
	}
	expect(new Set(seen).size).toBe(all);
});

test("SHELL-05 the first Tab offers to skip the navigation", async ({ page }) => {
	await open(page);
	await page.keyboard.press("Tab");
	await expect(page.getByRole("link", { name: "Skip to content" })).toBeInViewport();
	await page.keyboard.press("Enter");
	await expect(page).toHaveURL(/#main$/u);
});

for (const [name, width, height] of [
	["on the narrowest phone", 320, 568],
	["at 200% zoom", 640, 400],
	["on its side", 844, 390],
	["on a very wide screen", 2560, 1080],
] as const) {
	test(`SHELL-06 fits ${name}`, async ({ page }) => {
		await page.setViewportSize({ width, height });
		await open(page);
		await visitAll(page);
		expect(await overflow(page)).toBeLessThanOrEqual(0);
		// Nothing that can be pressed is cut off or covered.
		for (const control of await page.locator("a[href]:not([href='#main']), button, select").all()) {
			await control.scrollIntoViewIfNeeded();
			// Scrolling stops at whole pixels, so up to one of them may be outside.
			const { height: tall } = (await control.boundingBox())!;
			await expect(control).toBeInViewport({ ratio: 1 - 1 / tall });
			await control.click({ trial: true });
		}
	});
}

test("SHELL-06 fits with text twice as large", async ({ page }) => {
	await open(page);
	await page.evaluate(() => {
		document.documentElement.style.fontSize = "200%";
	});
	await visitAll(page);
	expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test("everything that can be pressed is large enough for a finger", async ({ page }) => {
	await open(page);
	await visitAll(page);
	for (const control of await page.locator("a[href]:not([href='#main']), button, select").all()) {
		const box = (await control.boundingBox())!;
		expect(
			Math.min(box.width, box.height),
			(await control.textContent()) ?? "",
		).toBeGreaterThanOrEqual(24);
	}
});

test("SHELL-08 nothing jumps while the page loads and is read", async ({ page }) => {
	await page.addInitScript(() => {
		const total = { value: 0, what: [] as string[] };
		Object.assign(globalThis, { shift: total });
		new PerformanceObserver((list) => {
			for (const entry of list.getEntries() as (PerformanceEntry & {
				value: number;
				hadRecentInput: boolean;
				sources: { node?: Element; previousRect: DOMRect; currentRect: DOMRect }[];
			})[]) {
				if (entry.hadRecentInput) {
					continue;
				}
				total.value += entry.value;
				for (const { node, previousRect, currentRect } of entry.sources) {
					const text = node?.textContent.slice(0, 40) ?? "";
					total.what.push(`${text}: y ${previousRect.y} to ${currentRect.y}`);
				}
			}
		}).observe({ type: "layout-shift", buffered: true });
	});
	await open(page);
	await visitAll(page);
	await page.waitForTimeout(500);
	const { value, what } = await page.evaluate(
		() => (globalThis as unknown as { shift: { value: number; what: string[] } }).shift,
	);
	expect(value, what.join("\n")).toBeLessThan(0.02);
});

test("SHELL-10 the policy that protects the page lets all of it work", async ({ page }) => {
	const broken: string[] = [];
	await page.exposeFunction("report", (text: string) => broken.push(text));
	await page.addInitScript(() => {
		document.addEventListener("securitypolicyviolation", (event) => {
			const { violatedDirective, blockedURI } = event;
			(globalThis as unknown as { report: (text: string) => void }).report(
				`${violatedDirective} ${blockedURI}`,
			);
		});
	});
	await open(page);
	await visitAll(page);
	await page.getByRole("button", { name: "Sound: off" }).click();
	await expect(page.getByRole("button", { name: "Sound: on" })).toBeVisible();
	await page.getByLabel("Keep projects about").selectOption("ai");
	await page.getByRole("slider").fill("600");
	expect(broken).toStrictEqual([]);
});

test("STAGE-02 a screen reader meets the name once, and no canvas", async ({ page }) => {
	await open(page);
	await expect(page.getByRole("heading", { name: "Mark Chu" })).toHaveCount(1);
	for (const canvas of await page.locator("canvas").all()) {
		await expect(canvas).toHaveAttribute("aria-hidden", "true");
	}
});

test("STAGE-05 without WebGPU there is a picture of the glass in the right order", async ({
	page,
}) => {
	await open(page, "/?p=head.4-sort.recent-grep.all");
	const picture = page.locator("main section img");
	await expect(picture).toHaveJSProperty("complete", true);
	expect(await picture.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(
		500,
	);
	const folder = await page.evaluate(() => (innerHeight > innerWidth ? "/stage/tall" : "/stage"));
	expect(await picture.evaluate((image: HTMLImageElement) => image.currentSrc)).toContain(
		`${folder}/head-sort-grep.avif`,
	);
	await page.getByRole("button", { name: /^head/u }).press("ArrowRight");
	await expect
		.poll(() => picture.evaluate((image: HTMLImageElement) => image.currentSrc))
		.toContain(`${folder}/sort-head-grep.avif`);
});

/** Lines of text that run into each other or off the screen, as the visitor sees them. */
const collisions = (page: Page) =>
	page.evaluate(() => {
		const lines: { text: string; box: DOMRect; parent: unknown }[] = [];
		const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
		for (let node = walker.nextNode(); node; node = walker.nextNode()) {
			const parent = node.parentElement!;
			const text = node.textContent?.trim() ?? "";
			if (text === "" || !parent.checkVisibility() || parent.closest("script, style, option, h1")) {
				continue;
			}
			const range = document.createRange();
			range.selectNodeContents(node);
			for (const box of range.getClientRects()) {
				if (box.width > 1 && box.top + scrollY >= 0) {
					lines.push({ text, box, parent });
				}
			}
		}
		for (const parent of document.querySelectorAll("select")) {
			const { x, y, width, height } = parent.getBoundingClientRect();
			// The letters are in the middle of a target that is taller.
			const box = new DOMRect(x, y + height / 4, width, height / 2);
			lines.push({ text: parent.selectedOptions[0]!.text, box, parent });
		}
		const off = lines.filter(({ box }) => box.left < 0 || box.right > innerWidth);
		const pairs = lines.flatMap((a, index) =>
			lines
				.slice(index + 1)
				.filter(({ parent, box }) => {
					const across = Math.min(a.box.right, box.right) - Math.max(a.box.left, box.left);
					const down = Math.min(a.box.bottom, box.bottom) - Math.max(a.box.top, box.top);
					// The boxes of two lines of one text may touch.
					return parent !== a.parent && across > 1 && down > Math.min(a.box.height, box.height) / 3;
				})
				.map(({ text }) => `${a.text} / ${text}`),
		);
		return [...new Set([...off.map(({ text }) => `${text} leaves the screen`), ...pairs])];
	});

for (const path of ["/", "/zh"]) {
	for (const width of [320, 390]) {
		for (const percent of [100, 200]) {
			test(`SHELL-06 ${path} keeps its texts apart at ${width}px and ${percent}% text`, async ({
				page,
			}) => {
				await page.setViewportSize({ width, height: 800 });
				const browser = await page.context().newCDPSession(page);
				await browser.send("Page.setFontSizes", {
					fontSizes: { standard: (16 * percent) / 100 },
				});
				await open(page, `${path}?p=head.4-grep.study-sort.recent`);
				expect(await collisions(page)).toStrictEqual([]);
				expect(await overflow(page)).toBeLessThanOrEqual(0);
				await page.locator("select", { has: page.locator("[value=infra]") }).selectOption("infra");
				expect(await collisions(page)).toStrictEqual([]);
			});
		}
	}
}

test("GRAIN-06 GRAIN-07 without WebGPU the finished year is there, with its facts in words", async ({
	page,
}) => {
	await open(page);
	await page.getByRole("heading", { name: /contributions in a year/u }).scrollIntoViewIfNeeded();
	await expect(page.getByRole("heading", { name: "1,271 contributions in a year." })).toBeVisible();
	await expect(page.getByText(/The brightest day, .+, had \d+\./u)).toBeVisible();
	const drawn = page.locator("svg[preserveAspectRatio='none']").filter({ visible: true });
	await expect(drawn).toHaveCount(1);
	expect(
		await drawn.locator("path").evaluate((path) => path.getAttribute("d")?.match(/M/gu)?.length),
	).toBe(1271);
});

test("GRAIN-07 the dates of the data are in the text", async ({ page }) => {
	await open(page);
	await expect(page.getByText(/active days of public GitHub activity, .+ to .+\./u)).toBeAttached();
});

test("sound is off until it is asked for", async ({ page }) => {
	await open(page);
	const toggle = page.getByRole("button", { name: "Sound: off" });
	await expect(toggle).toBeVisible();
	await toggle.click();
	await page.getByRole("button", { name: "Sound: on" }).click();
	await expect(toggle).toBeVisible();
});

test("looks as it should", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await open(page);
	await visitAll(page);
	await expect(page.locator("main section img")).toHaveJSProperty("complete", true);
	await expect(page).toHaveScreenshot("home.png", { fullPage: true });
});

test("SHELL-07 the first load brings at most 220 KB of JavaScript, and no graphics", async ({
	request,
}) => {
	const text = (path: string) => request.get(path).then((response) => response.text());
	const urls = new Set((await text("/")).match(/\/assets\/[^"' ]+\.js/gu));
	// What the page names, and what those files need before they can run.
	for (const url of urls) {
		for (const [, name] of (await text(url)).matchAll(
			/(?:from|import)\s*["'`]\.\/([^"'`]+\.js)["'`]/gu,
		)) {
			urls.add(`/assets/${name}`);
		}
	}
	expect(urls.size).toBeGreaterThan(1);
	let size = 0;
	for (const url of urls) {
		const code = await text(url);
		expect(code, url).not.toContain("createRenderPipeline");
		size += gzipSync(code).length;
	}
	expect(size / 1024).toBeLessThan(220);
	// The test above would also pass if the graphics were nowhere.
	expect(size / 1024).toBeGreaterThan(100);
});
