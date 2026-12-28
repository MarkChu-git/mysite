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
	test(`SUM-01 ${path} opens with one paragraph, the cats and nothing else`, async ({ page }) => {
		await open(page, path);
		await expect(page.locator("main section").first().locator("div").first()).toBeInViewport({
			ratio: 1,
		});
		await expect(page.getByRole("button", { name: last })).toBeInViewport({ ratio: 1 });
		for (const later of ["dialog a", "#days", "#light"]) {
			await expect(page.locator(later).first()).not.toBeInViewport();
		}
	});
}

test("SUM-09 says what this is, and which cat it is named after now", async ({ page }) => {
	await open(page);
	const text = page.locator("main section").first();
	await expect(text).toContainText("welcome to markOS, my personal site.", { useInnerText: true });
	const name = text.getByRole("button", { name: "markOS" });
	const face = () => name.locator("svg").innerHTML();
	await expect(opened(page)).toHaveCount(0);
	const seen = new Set<string>();
	for (const cat of ["Ginger", "Tuxedo", "Calico", "Ragdoll", "Siamese", "Ginger"]) {
		await name.click();
		await expect(opened(page)).toContainText(`markOS ${cat}`);
		await expect(opened(page)).toContainText("macOS was named after big cats.");
		seen.add(await face());
	}
	expect(seen.size).toBe(5);
	await page.keyboard.press("Escape");
	await expect(opened(page)).toHaveCount(0);
	// The next time it is still the same one.
	await name.click();
	await expect(opened(page)).toContainText("markOS Ginger");
});

test("SUM-09 the face beside the name looks at the pointer", async ({ page }) => {
	await open(page);
	const face = page.getByRole("button", { name: "markOS" }).locator("svg");
	const box = (await face.boundingBox())!;
	const at = async (x: number) => {
		await page.mouse.move(x, box.y + box.height / 2);
		await page.waitForTimeout(100);
		return face.innerHTML();
	};
	const all = [
		await at(1),
		await at(box.x + box.width / 2),
		await at(page.viewportSize()!.width - 1),
	];
	expect(new Set(all).size).toBe(3);
});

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

	test("SUM-04 is the same card in Chinese", async ({ page }) => {
		const cardOf = async (path: string) => {
			await open(page, path);
			const card = page.locator("#student");
			await expect(card).toHaveText(/^\s*$/u);
			return card.locator("img").getAttribute("src");
		};
		expect(await cardOf("/zh")).toBe(await cardOf("/"));
	});

	test("SUM-04 is a picture without scripts", async ({ browser }) => {
		const context = await browser.newContext({ javaScriptEnabled: false });
		const page = await context.newPage();
		await page.goto("/");
		await university(page).click();
		await expect(student(page).locator("img")).toBeVisible();
		await context.close();
	});
});

test("SUM-09 all of the note about the name fits on a phone", async ({ page }) => {
	await page.setViewportSize({ width: 375, height: 700 });
	await open(page);
	await page.getByRole("button", { name: "markOS" }).click();
	await expect(opened(page)).toHaveCSS("opacity", "1");
	const [left, right] = await opened(page).evaluate((note) => {
		const text = document.createRange();
		text.selectNodeContents(note);
		const box = text.getBoundingClientRect();
		return [box.left, box.right];
	});
	expect(left).toBeGreaterThan(0);
	expect(right).toBeLessThan(375);
});

test("SUM-05 the bars read out a week, and lead to every day", async ({ page }) => {
	await open(page);
	const link = words(page, "Here is every day of it");
	const bars = link.locator("svg");
	await bars.hover({ position: { x: 3, y: 20 } });
	const first = await opened(page).textContent();
	expect(first).toMatch(/^\d+ things in the week of \w/u);
	await bars.hover({ position: { x: 60, y: 20 } });
	await expect(opened(page)).not.toHaveText(first ?? "");
	await page.mouse.move(2, 2);
	await expect(opened(page)).toHaveCount(0);
	await link.click();
	await expect(page).toHaveURL(/#days$/u);
	await expect(page.locator("#days")).toBeInViewport();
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
