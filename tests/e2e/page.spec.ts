import { gzipSync } from "node:zlib";

import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import sharp from "sharp";

import { expect, goTo, open, openProjects, test, visitAll } from "./setup.ts";

const LANGUAGES = [
	{
		path: "/",
		lang: "en",
		other: "/zh",
		title: "markOS, the personal site of Mark Chu",
		intro: "my personal site.",
	},
	{
		path: "/zh",
		lang: "zh",
		other: "/",
		title: "markOS，Mark Chu 的个人网站",
		intro: "我的个人网站。",
	},
] as const;

/** Everything that can be pressed now. */
const controls = (page: Page) =>
	page.locator("a[href]:not([href='#main'], [popover] *), button").filter({ visible: true }).all();

const overflow = (page: Page) =>
	page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const { path, lang, other, title, intro } of LANGUAGES) {
	test.describe(`in ${lang}`, () => {
		test("CAT-01 the introduction and the cats are there without scripts", async ({ browser }) => {
			const context = await browser.newContext({ javaScriptEnabled: false });
			const page = await context.newPage();
			await page.goto(path);
			await expect(page.getByRole("heading", { level: 1, name: title })).toBeAttached();
			await expect(page.getByText(intro)).toBeVisible();
			const cats = page.locator("main picture img");
			await expect(cats).toBeInViewport();
			expect(
				await cats.evaluate(({ naturalWidth }: HTMLImageElement) => naturalWidth),
			).toBeGreaterThan(100);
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
				["en", "https://markos.cat/"],
				["zh", "https://markos.cat/zh"],
				["x-default", "https://markos.cat/"],
			]);
			await page.locator("header a[hreflang]").click();
			await expect(page).toHaveURL(new URL(other, baseURL).href);
		});

		test("SHELL-04 has no accessibility faults that axe can find", async ({ page }) => {
			await open(page, path);
			await visitAll(page);
			const faults = async () => {
				const { violations } = await new AxeBuilder({ page })
					.withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
					.analyze();
				return violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)]);
			};
			expect(await faults()).toStrictEqual([]);
			// With a note open over the text.
			await page.locator("main a[href='#days'] svg").hover();
			await expect(page.locator(":popover-open")).toBeVisible();
			await page.waitForTimeout(300);
			expect(await faults()).toStrictEqual([]);
		});

		test("SHELL-11 has what a shared link needs", async ({ page, request }) => {
			await page.goto(path);
			const meta = (name: string) =>
				page.locator(`meta[property="${name}"], meta[name="${name}"]`).getAttribute("content");
			expect((await meta("description"))?.length).toBeGreaterThan(20);
			await expect(page).toHaveTitle(title);
			expect(await meta("og:title")).toBe(title);
			expect(await meta("og:site_name")).toBe("markOS");
			expect(await meta("twitter:card")).toBe("summary_large_image");
			expect(await page.locator('link[rel="canonical"]').getAttribute("href")).toBe(
				`https://markos.cat${path}`,
			);
			const pathOf = async (name: string) => new URL((await meta(name)) ?? "").pathname;
			expect(await pathOf("og:image")).toMatch(new RegExp(`^/share/${lang}-[a-z]+\\.jpg$`, "u"));
			const picture = await request.get(await pathOf("og:image"));
			expect(picture.headers()["content-type"]).toBe("image/jpeg");
			expect(picture.headers()["cross-origin-resource-policy"]).toBeUndefined();
			const body = await picture.body();
			expect(body.length).toBeLessThan(300_000);
			const { width, height } = await sharp(body).metadata();
			expect([width, height].map(String)).toStrictEqual([
				await meta("og:image:width"),
				await meta("og:image:height"),
			]);
			const film = await request.get(await pathOf("og:video"));
			expect(film.headers()["content-type"]).toBe("video/mp4");
			// Messages on a phone take 10 MB for everything together.
			expect((await film.body()).length).toBeLessThan(2_000_000);
			for (const icon of ["icon", "apple-touch-icon"]) {
				const href = await page.locator(`link[rel="${icon}"]`).getAttribute("href");
				expect((await request.get(href ?? "")).headers()["content-type"]).toMatch(/^image\//u);
			}
			const site = JSON.parse(
				(await page.locator('script[type="application/ld+json"]').textContent()) ?? "",
			);
			expect(site).toMatchObject({
				"@type": "WebSite",
				name: "markOS",
				about: { "@type": "Person", name: "Mark Chu" },
			});
		});

		test("SHELL-12 a page that does not exist leads home", async ({ page }) => {
			const response = await page.goto(`${path === "/" ? "" : path}/no/such/page`);
			expect(response?.status()).toBe(404);
			await page.getByRole("main").getByRole("link").click();
			await expect(page.getByRole("heading", { level: 1, name: title })).toBeAttached();
			await expect(page.locator("html")).toHaveAttribute("lang", lang);
		});

		test("reads well to a screen reader", async ({ page }) => {
			await open(page, path);
			await visitAll(page);
			await expect(page.locator("#light").getByRole("status")).toContainText("12");
			await expect(page.locator("body")).toMatchAriaSnapshot({ name: `${lang}.aria.yml` });
		});
	});
}

test.describe("in a Chinese browser", () => {
	test.use({ locale: "zh-CN" });

	test("SHELL-17 the front page is Chinese, until English is chosen", async ({ page, baseURL }) => {
		await open(page, "/");
		await expect(page).toHaveURL(new URL("/zh", baseURL).href);
		await expect(page.locator("html")).toHaveAttribute("lang", "zh");

		await page.locator("header a[hreflang='en']").click();
		await expect(page).toHaveURL(new URL("/", baseURL).href);
		await expect(page.locator("html")).toHaveAttribute("lang", "en");

		// As if typed in the next day.
		await page.goto("about:blank");
		await open(page, "/");
		await expect(page).toHaveURL(new URL("/", baseURL).href);
		await expect(page.locator("header a[hreflang]")).toHaveText("中");
	});

	test("SHELL-18 a choice in another tab does not change the page that is open", async ({
		page,
		context,
		baseURL,
	}) => {
		const choose = (value: string) =>
			context.addCookies([{ name: "PARAGLIDE_LOCALE", value, url: new URL("/", baseURL).href }]);
		await choose("en");
		await open(page, "/");
		await choose("zh");
		// Reading on draws the bar again.
		await visitAll(page);
		await expect(page.locator("header a[hreflang]")).toHaveText("中");
		await expect(page.getByRole("navigation")).not.toContainText(/\p{Script=Han}/u);
	});

	test("SHELL-18 English can be chosen without scripts", async ({ browser, baseURL }) => {
		const context = await browser.newContext({ javaScriptEnabled: false, locale: "zh-CN" });
		const page = await context.newPage();
		await page.goto("/");
		await expect(page).toHaveURL(new URL("/zh", baseURL).href);
		await page.locator("header a[hreflang='en']").click();
		await expect(page).toHaveURL(new URL("/", baseURL).href);
		await expect(page.locator("html")).toHaveAttribute("lang", "en");
		await context.close();
	});
});

test("SHELL-05 Tab reaches everything, in the order of the page, and shows where it is", async ({
	page,
}) => {
	await open(page);
	await visitAll(page);
	const all = await page
		.locator("a[href], button, input, [role=slider]")
		.evaluateAll(
			(elements) =>
				elements.filter(
					(element) =>
						element instanceof HTMLElement &&
						element.tabIndex >= 0 &&
						element.checkVisibility() &&
						!element.closest("[inert]"),
				).length,
		);
	let seen = 0;
	let lastTop = -1;
	for (let turn = 0; turn < all; turn += 1) {
		await page.keyboard.press("Tab");
		const now = await page.evaluate(() => {
			const element = document.activeElement!;
			const store = globalThis as { visited?: Set<Element> };
			store.visited ??= new Set();
			const { visited } = store;
			visited.add(element);
			// The slider covers the whole spectrum, so its knob shows the focus.
			const knob = element.matches("[type=range]") && element.nextElementSibling?.lastElementChild;
			// The small slider shows it around all of its colours.
			const around = element.closest(".wake-slider")?.parentElement;
			const style = getComputedStyle(around ?? element);
			const hasRing = knob instanceof Element && getComputedStyle(knob).boxShadow.includes("6px");
			const box = element.getBoundingClientRect();
			return {
				name: element.outerHTML.slice(0, 80),
				isMarked:
					hasRing || (style.outlineStyle !== "none" && Number.parseFloat(style.outlineWidth) >= 2),
				isOnScreen: box.bottom > 0 && box.top < innerHeight && box.width > 0,
				top: box.top + scrollY,
				visited: visited.size,
			};
		});
		expect(now.isMarked, `${now.name} shows no focus`).toBe(true);
		expect(now.isOnScreen, `${now.name} is out of sight`).toBe(true);
		if (turn > 0) {
			expect(now.top, `${now.name} comes too early`).toBeGreaterThan(lastTop - 120);
		}
		lastTop = now.top;
		seen = now.visited;
	}
	expect(seen).toBe(all);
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
		for (const control of await controls(page)) {
			await control.scrollIntoViewIfNeeded();
			// Scrolling stops at whole pixels, so up to one of them may be outside.
			const { height: tall } = (await control.boundingBox())!;
			await expect(control).toBeInViewport({ ratio: 1 - 1 / tall });
			expect(
				await control.evaluate((element) => {
					// The first line of a link that takes two.
					const [box] = element.getClientRects();
					const top =
						box &&
						document.elementFromPoint(box.x + box.width / 2, box.y + Math.min(box.height / 2, 60));
					return element.contains(top ?? null);
				}),
				await control.evaluate(({ outerHTML }) => outerHTML.slice(0, 90)),
			).toBe(true);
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
	for (const control of await controls(page)) {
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
		// When this test goes to another place, all that was in sight is gone, so nothing can jump. If
		// something below the window grows in that same frame, the browser still counts it as a jump.
		const frames: { start: number; moved: boolean }[] = [];
		let last = scrollY;
		const look = () => {
			frames.push({ start: performance.now(), moved: Math.abs(scrollY - last) > innerHeight / 4 });
			last = scrollY;
			requestAnimationFrame(look);
		};
		requestAnimationFrame(look);
		new PerformanceObserver((list) => {
			for (const entry of list.getEntries() as (PerformanceEntry & {
				value: number;
				hadRecentInput: boolean;
				sources: { node?: Element; previousRect: DOMRect; currentRect: DOMRect }[];
			})[]) {
				const frame = frames.findLast(({ start }) => start <= entry.startTime);
				if (entry.hadRecentInput || frame?.moved === true) {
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

// `patches/` holds the fix for the framework, which looked only at the oldest of such news.
test("a visit reports how fast it was once, when the page is left", async ({ page }) => {
	const sent: unknown[] = [];
	await page.route("**/api/visits", async (route) => {
		sent.push(route.request().postDataJSON());
		await route.fulfill({ status: 204 });
	});
	await open(page, "/zh");
	await visitAll(page);
	await page.waitForTimeout(500);
	expect(sent).toStrictEqual([]);
	await page.evaluate(() => {
		Object.defineProperty(document, "visibilityState", { value: "hidden" });
		document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
	});
	await expect.poll(() => sent.length).toBe(1);
	await page.waitForTimeout(300);
	expect(sent).toHaveLength(1);
	const { page: path, vitals } = sent[0] as { page: string; vitals: { name: string }[] };
	expect(path).toBe("/zh");
	expect(vitals.map(({ name }) => name)).toEqual(expect.arrayContaining(["FCP", "TTFB"]));
});

test("SHELL-21 a file that is not there yet does not break the page for good", async ({
	page,
	problems,
}) => {
	let isThere = false;
	await page.route(/\/assets\/below-[^/]+\.js/u, async (route) => {
		await (isThere ? route.continue() : route.fulfill({ status: 404, body: "" }));
	});
	await page.goto("/");
	await expect(page.getByRole("heading", { name: "This did not load" })).toBeVisible();
	await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
	isThere = true;
	// Nobody presses anything.
	await expect(page.getByRole("heading", { name: "Every day of making things" })).toBeAttached({
		timeout: 15_000,
	});
	// The browser has complained about that file, and about nothing else.
	expect(problems.filter((text) => !text.includes("/assets/below-"))).toStrictEqual([]);
	problems.length = 0;
});

test("SHELL-19 a part in sight works on a device that is late with its news", async ({ page }) => {
	await page.addInitScript(() => {
		const Real = IntersectionObserver;
		const late = new Set<() => void>();
		let isLate = true;
		globalThis.IntersectionObserver = class extends Real {
			constructor(tell: IntersectionObserverCallback, options?: IntersectionObserverInit) {
				let news: IntersectionObserverEntry[] = [];
				super((entries, observer) => {
					news.push(...entries);
					const tellAll = () => {
						if (news.length > 0) {
							tell(news, observer);
							news = [];
						}
					};
					if (isLate) {
						late.add(tellAll);
					} else {
						tellAll();
					}
				}, options);
			}
		};
		addEventListener("caught-up", () => {
			isLate = false;
			for (const tellAll of late) {
				tellAll();
			}
		});
	});
	await open(page);
	const light = page.locator("#light");
	// The page watches the place of this part, and has been told that it is not in sight.
	await page.waitForFunction(() => {
		const place = document.querySelector("#light")!.parentElement!;
		return Object.keys(place).some((key) => key.startsWith("__reactFiber"));
	});
	await page.waitForTimeout(300);
	await light.evaluate((element) => {
		element.scrollIntoView({ behavior: "instant" });
	});
	await page.waitForTimeout(300);
	await page.evaluate(() => dispatchEvent(new Event("caught-up")));
	await expect(light.getByRole("status")).toHaveText("12 visitors so far");
});

for (const width of [320, 390, 1440]) {
	test(`SHELL-08 the number of visitors has its place before it comes, at ${width}px`, async ({
		page,
		api,
	}) => {
		const answer = Promise.withResolvers<true>();
		await page.route("**/api/spectrum", async (route) => {
			await answer.promise;
			await route.fulfill({ json: api.spectrum });
		});
		await page.setViewportSize({ width, height: 800 });
		await open(page);
		await goTo(page, "light");
		const height = () =>
			page.locator("#light").evaluate((element) => element.getBoundingClientRect().height);
		const before = await height();
		answer.resolve(true);
		await expect(page.locator("#light [role=status]")).toContainText("12");
		expect(await height()).toBe(before);
	});
}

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
	const sound = page.getByRole("button", { name: "Sound" });
	await sound.click();
	await expect(sound).toHaveAttribute("aria-pressed", "true");
	await openProjects(page);
	await page.keyboard.press("Escape");
	await page.getByRole("slider", { name: "Where the light falls" }).press("ArrowRight");
	await page.locator("#light input").fill("600");
	await page.locator(".dither-veil canvas").hover();
	expect(broken).toStrictEqual([]);
});

test("CAT-02 a screen reader meets the title once, and no canvas", async ({ page }) => {
	await open(page);
	await expect(page.locator("main canvas").first()).toBeAttached();
	await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
	for (const canvas of await page.locator("canvas").all()) {
		await expect(canvas).toHaveAttribute("aria-hidden", "true");
	}
});

test("SHELL-14 the bar says what is being read, and the name only once it has gone by", async ({
	page,
}) => {
	await open(page);
	await visitAll(page);
	const bar = page.getByRole("banner");
	const name = bar.locator("a[href='#main']");
	const current = bar.locator("[aria-current]");
	await expect(name).toHaveAttribute("inert");
	await expect(current).toHaveCount(0);
	for (const [link, id] of [
		["Days", "days"],
		["Colour", "light"],
	] as const) {
		await bar.getByRole("link", { name: link }).click();
		await expect(page).toHaveURL(new RegExp(`#${id}$`, "u"));
		await expect(current).toHaveText(link);
		await expect(name).not.toHaveAttribute("inert");
	}
	await page.evaluate(() => {
		scrollTo({ top: 0, behavior: "instant" });
	});
	await expect(name).toHaveAttribute("inert");
});

test("SHELL-14 the light in the bar is on the part that was pressed, though the bar gets longer", async ({
	page,
	isMobile,
}) => {
	await open(page);
	await visitAll(page);
	const days = page.getByRole("banner").getByRole("link", { name: "Days" });
	const before = (await days.boundingBox())!;
	await days.click();
	// On a phone there is no room for the name.
	const further = isMobile ? -1 : 20;
	await expect.poll(async () => (await days.boundingBox())!.x).toBeGreaterThan(before.x + further);
	await page.waitForTimeout(600);
	// The light is the first of two things in a link, and the word is the other.
	await expect(days.locator("span")).toHaveCount(2);
	await expect(
		page.getByRole("banner").getByRole("button", { name: "Projects" }).locator("span"),
	).toHaveCount(1);
});

test("GRAIN-04 a link to the days leads to where their lines are finished", async ({ page }) => {
	await open(page);
	await visitAll(page);
	await page.getByRole("banner").getByRole("link", { name: "Days" }).click();
	await expect(page).toHaveURL(/#days$/u);
	const below = () =>
		page
			.locator("#days")
			.evaluate((part) => Math.abs(part.getBoundingClientRect().bottom - innerHeight));
	await expect.poll(below).toBeLessThan(80);
});

test("SHELL-20 only what is worth copying can be selected", async ({ page, isMobile }) => {
	await open(page);
	await visitAll(page);
	const selected = () => page.evaluate(() => String(getSelection()).trim());
	const { width, height } = page.viewportSize()!;
	const drag = async (from: readonly [number, number], to: readonly [number, number]) => {
		await page.mouse.move(...from);
		await page.mouse.down();
		await page.mouse.move(...to, { steps: 6 });
		await page.mouse.up();
	};
	// From the empty floor up over the text, and twice on the floor.
	await drag([width - 8, height - 12], [30, 120]);
	expect(await selected()).toBe("");
	await page.mouse.dblclick(width - 8, height - 12);
	expect(await selected()).toBe("");
	for (const id of ["days", "light", "contact"]) {
		const title = page.locator(`#${id} h2`);
		await title.scrollIntoViewIfNeeded();
		await title.dblclick({ position: { x: 20, y: 12 }, force: true });
		expect(await selected(), id).toBe("");
	}
	const choice = (selector: string) =>
		page
			.locator(selector)
			.first()
			.evaluate((element) => getComputedStyle(element).userSelect);
	expect(await choice("#contact a[href^='mailto:']")).toBe("text");
	// On a phone, a finger that stays on the text wants one of its words, or a cat.
	expect(await choice("main section div div")).toBe(isMobile ? "none" : "text");
});

/** How many pixels in a picture of the portrait have a colour. */
const colourIn = async (shot: Buffer) => {
	const { data } = await sharp(shot).removeAlpha().raw().toBuffer({ resolveWithObject: true });
	let count = 0;
	for (let at = 0; at < data.length; at += 3) {
		const rgb = [data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0];
		count += Math.max(...rgb) - Math.min(...rgb) > 60 ? 1 : 0;
	}
	return count;
};

test("SHELL-15 the head is made of dots, and a pointer brings out its colours", async ({
	page,
}) => {
	await open(page);
	await goTo(page, "contact");
	const veil = page.locator(".dither-veil");
	await expect(veil.locator("canvas")).toBeVisible();
	// The dots come up from nothing.
	await page.waitForTimeout(3000);
	const head = page.locator("#contact img");
	const before = await colourIn(await head.screenshot());
	expect(before).toBeLessThan(100);
	const box = (await veil.boundingBox())!;
	// Under a pointer the head is drawn all the time, which takes every core of a machine without a
	// graphics card. So it is one stroke, and the counting waits until the pointer has left.
	const stroke = async () => {
		await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.3);
		await page.mouse.move(box.x + box.width * 0.57, box.y + box.height * 0.52);
		const shot = await head.screenshot();
		await page.mouse.move(1, 1);
		return colourIn(shot);
	};
	await expect.poll(stroke, { timeout: 25_000 }).toBeGreaterThan(before + 1000);
});

test("SHELL-15 a finger on the head does not take the page along", async ({ browser }) => {
	const context = await browser.newContext({
		viewport: { width: 390, height: 844 },
		hasTouch: true,
		isMobile: true,
	});
	const page = await context.newPage();
	await open(page);
	await goTo(page, "contact");
	const head = page.locator("#contact img");
	await expect(head).toBeInViewport({ ratio: 1 });
	const box = (await head.boundingBox())!;
	const devtools = await context.newCDPSession(page);
	const y = Math.round(box.y + box.height / 2);
	/** How far the page goes with a finger that is drawn down over it. */
	const scrolled = async (x: number) => {
		const before = await page.evaluate(() => scrollY);
		const touch = (type: "touchStart" | "touchMove" | "touchEnd", down = 0) =>
			devtools.send("Input.dispatchTouchEvent", {
				type,
				touchPoints: type === "touchEnd" ? [] : [{ x: Math.round(x), y: y + down }],
			});
		await touch("touchStart");
		for (let down = 15; down <= 150; down += 15) {
			await touch("touchMove", down);
			await page.waitForTimeout(16);
		}
		await touch("touchEnd");
		await page.waitForTimeout(300);
		return before - (await page.evaluate(() => scrollY));
	};
	expect(await scrolled(box.x + box.width / 2)).toBe(0);
	expect(await scrolled(box.x + box.width + 60)).toBeGreaterThan(80);
	await context.close();
});

test("SHELL-15 without WebGL the head is a picture", async ({ page }) => {
	await page.addInitScript(() => {
		HTMLCanvasElement.prototype.getContext = () => null;
	});
	await open(page);
	await goTo(page, "contact");
	const picture = page.locator("#contact img");
	await expect(picture).toBeVisible();
	await expect(page.locator(".dither-veil")).toHaveCount(0);
	await expect
		.poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth))
		.toBeGreaterThan(500);
	expect(await colourIn(await picture.screenshot())).toBeGreaterThan(1000);
});

/** Lines of text that run into each other or off the screen, as the visitor sees them. */
const collisions = (page: Page) =>
	page.evaluate(() => {
		const lines: { text: string; box: DOMRect; parent: Element }[] = [];
		/** Once the page has moved, its text passes behind the glass of the bar. */
		const isBehindBar = (a: Element, b: Element) =>
			scrollY > 0 && (a.closest("header") === null) !== (b.closest("header") === null);
		const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
		for (let node = walker.nextNode(); node; node = walker.nextNode()) {
			const parent = node.parentElement!;
			const text = node.textContent?.trim() ?? "";
			if (
				text === "" ||
				!parent.checkVisibility({ opacityProperty: true }) ||
				parent.closest("script, style, option, h1") ||
				// Said, not shown.
				parent.offsetWidth <= 1
			) {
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
		const off = lines.filter(({ box }) => box.left < 0 || box.right > innerWidth);
		const pairs = lines.flatMap((a, index) =>
			lines
				.slice(index + 1)
				.filter(({ parent, box }) => {
					const across = Math.min(a.box.right, box.right) - Math.max(a.box.left, box.left);
					const down = Math.min(a.box.bottom, box.bottom) - Math.max(a.box.top, box.top);
					// The boxes of two lines of one text may touch.
					return (
						parent !== a.parent &&
						!isBehindBar(parent, a.parent) &&
						across > 1 &&
						down > Math.min(a.box.height, box.height) / 3
					);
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
				await open(page, path);
				expect(await collisions(page)).toStrictEqual([]);
				expect(await overflow(page)).toBeLessThanOrEqual(0);
				await goTo(page, "contact");
				expect(await collisions(page)).toStrictEqual([]);
				expect(await overflow(page)).toBeLessThanOrEqual(0);
			});
		}
	}
}

test("GRAIN-06 GRAIN-07 without WebGPU every finished line is there, with its facts in words", async ({
	page,
}) => {
	await open(page);
	const heading = page.getByRole("heading", { name: "Every day of making things" });
	await heading.scrollIntoViewIfNeeded();
	await expect(heading).toBeVisible();
	await expect(
		page.getByText(/1,271 things in the last year\. The brightest day, .+, had \d+\./u),
	).toBeAttached();
	const drawn = page.locator("#days svg[preserveAspectRatio='none']").filter({ visible: true });
	await expect(drawn).toHaveCount(1);
	expect(
		await drawn.locator("path").evaluate((path) => path.getAttribute("d")?.match(/M/gu)?.length),
	).toBe(1271);
});

test("GRAIN-07 the dates of the data are in the text", async ({ page }) => {
	await open(page);
	await expect(page.getByText(/There was something on \d+ days, from .+ to .+\./u)).toBeAttached();
});

test("sound is off until it is asked for", async ({ page }) => {
	await open(page);
	const toggle = page.getByRole("button", { name: "Sound" });
	for (const isOn of ["false", "true", "false"]) {
		await expect(toggle).toHaveAttribute("aria-pressed", isOn);
		await toggle.click();
	}
});

test("looks as it should", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await open(page);
	await visitAll(page);
	await expect(page.locator("main canvas").first()).toBeAttached();
	await expect(page).toHaveScreenshot("home.png", { fullPage: true });
	await openProjects(page);
	await expect(page).toHaveScreenshot("projects.png");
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

test("SHELL-07 the styles of the admin pages stay with the admin pages", async ({ request }) => {
	const linksOf = async (path: string) =>
		(await (await request.get(path)).text()).match(/\/assets\/board-[^"' ]+\.css/gu);
	expect(await linksOf("/")).toBeNull();
	expect(await linksOf("/admin")).not.toBeNull();
});
