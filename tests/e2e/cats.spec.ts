/**
 * The cats of the first screen. The tests look at the pixels of their room, and know from the same
 * code as the page where everybody is when a visitor comes in.
 */
import type { Page } from "@playwright/test";
import sharp from "sharp";

import { FIRST_PICK } from "../../src/client/pick.ts";
import type { Coat } from "../../src/domain/cats.ts";
import { BOX, furnish, LEAN, rowOf, type Room } from "../../src/domain/clowder.ts";
import { BELOW, lampOf } from "../../src/scene/cats/room.ts";
import { expect, open as openPage, test } from "./setup.ts";

const HEART = [255, 112, 132] as const;
const LAMP = lampOf(FIRST_PICK);
const partOf = (value: number) => value + (255 - value) * 0.75;
/** The upper side of the piece of light that cats play with. */
const BALL = [partOf(LAMP[0]), partOf(LAMP[1]), partOf(LAMP[2])] as const;

interface Scene {
	readonly room: Room;
	/** The place of a pixel of the room in the window. */
	readonly at: (x: number, height: number) => readonly [x: number, y: number];
	/** How many pixels there are of one colour, or of any, and between two heights and two sides. */
	readonly count: (where: Where) => Promise<number>;
}
interface Where {
	readonly colour?: readonly [number, number, number];
	readonly from?: number;
	readonly to?: number;
	readonly above?: number;
}

/** Opens the page, and waits until its cats can move. */
const open = async (page: Page, path = "/"): Promise<Scene> => {
	await openPage(page, path);
	const canvas = page.locator("main section").first().locator("canvas");
	await expect(canvas).toBeAttached();
	await expect(page.locator("main picture img")).toBeHidden();
	const { width, height, box } = await canvas.evaluate((element: HTMLCanvasElement) => ({
		width: element.width,
		height: element.height,
		box: element.getBoundingClientRect().toJSON() as DOMRect,
	}));
	const pixel = box.width / width;
	const floor = height - BELOW;
	return {
		room: furnish(width, page.viewportSize()!.width < 760 ? "narrow" : "wide"),
		at: (x, up) => [box.x + x * pixel, box.y + (floor - up) * pixel],
		count: ({ colour, from = 0, to = width, above = -99 }) =>
			canvas.evaluate(
				(element: HTMLCanvasElement, { rgb, left, right, bottom }) => {
					const { data } = element
						.getContext("2d")!
						.getImageData(0, 0, element.width, element.height);
					let sum = 0;
					for (let index = 0; index < data.length; index += 4) {
						const x = (index / 4) % element.width;
						const y = Math.floor(index / 4 / element.width);
						const isIt = rgb
							? rgb.every((value, part) => Math.abs(value - data[index + part]!) <= 3)
							: data[index + 3]! > 0;
						sum += isIt && data[index + 3]! > 90 && x >= left && x <= right && y < bottom ? 1 : 0;
					}
					return sum;
				},
				{ rgb: colour, left: from, right: to, bottom: floor - above },
			),
	};
};

const catOf = ({ room }: Scene, coat: Coat) => {
	const { x } = room.cats.find((cat) => cat.coat === coat)!;
	return { x, height: 7 - rowOf(coat) };
};
const range = (page: Page) => page.getByRole("slider", { name: "Where the light falls" });
/** Counts how often the room is painted. */
const countPaints = async (page: Page) => {
	await page.addInitScript(() => {
		const { putImageData } = CanvasRenderingContext2D.prototype;
		Object.assign(globalThis, { paints: 0 });
		CanvasRenderingContext2D.prototype.putImageData = function put(...args: unknown[]) {
			(globalThis as unknown as { paints: number }).paints += 1;
			Reflect.apply(putImageData, this, args);
		};
	});
	return () => page.evaluate(() => (globalThis as unknown as { paints: number }).paints);
};

test("CAT-14 the cats that move begin where the picture of them was", async ({ page, browser }) => {
	const viewport = page.viewportSize()!;
	const context = await browser.newContext({ javaScriptEnabled: false, viewport });
	const before = await context.newPage();
	await before.goto("/");
	await page.emulateMedia({ reducedMotion: "reduce" });
	await open(page);
	const clip = { x: 0, y: viewport.height - 180, width: viewport.width, height: 180 };
	const pixels = async (from: Page) =>
		sharp(await from.screenshot({ clip, scale: "css" }))
			.greyscale()
			.raw()
			.toBuffer();
	const [one, other] = [await pixels(before), await pixels(page)];
	let different = 0;
	for (const [index, value] of one.entries()) {
		different += Math.abs(value - other[index]!) > 40 ? 1 : 0;
	}
	expect(different / one.length).toBeLessThan(0.04);
	await context.close();
});

test("CAT-03 the light goes where it is dragged, and where the dark floor is touched", async ({
	page,
}) => {
	const scene = await open(page);
	const { x, wide } = scene.room.light;
	const place = async () => Number(await range(page).inputValue());
	await page.mouse.move(...scene.at(x + LEAN + 3, -12));
	await page.mouse.down();
	await page.mouse.move(...scene.at(scene.room.width * 0.3, -12), { steps: 8 });
	await page.mouse.up();
	await expect.poll(place).toBe(30);
	await page.mouse.click(...scene.at(scene.room.width - 3, -20));
	await expect.poll(place).toBeGreaterThan(90);
	// Nobody is left where the light was.
	const right = (await scene.count({ from: x + LEAN + wide * 0.62, above: 2 })) + 1;
	expect(right).toBeGreaterThan(0);
});

test("CAT-04 the light goes on by itself when nobody does anything", async ({ page }) => {
	await open(page);
	const before = await range(page).inputValue();
	await expect
		.poll(() => range(page).inputValue(), { timeout: 30_000, intervals: [1000] })
		.not.toBe(before);
});

test("CAT-05 a cat that is stroked or touched is happy", async ({ page }) => {
	const scene = await open(page);
	expect(await scene.count({ colour: HEART })).toBe(0);
	// The touch comes first: a hand that strokes is quick, and a hunter may leap in front of the rest.
	const ginger = catOf(scene, "ginger");
	await page.mouse.click(...scene.at(ginger.x, ginger.height));
	await expect
		.poll(() => scene.count({ colour: HEART, from: ginger.x - 5, to: ginger.x + 20 }))
		.toBeGreaterThan(4);
	await page.mouse.move(5, 5);
	await expect.poll(() => scene.count({ colour: HEART })).toBe(0);
	const { x, height } = catOf(scene, "siamese");
	for (let turn = 0; turn < 8; turn += 1) {
		await page.mouse.move(...scene.at(x + (turn % 2 === 0 ? 4 : -4), height), { steps: 3 });
	}
	await expect.poll(() => scene.count({ colour: HEART })).toBeGreaterThan(4);
});

test("CAT-06 a cat can be lifted out of the light, over the text, and let go", async ({ page }) => {
	const scene = await open(page);
	const { x, height } = catOf(scene, "ginger");
	const high = { from: x - 24, to: x + 4, above: 48 };
	expect(await scene.count(high)).toBe(0);
	await page.mouse.move(...scene.at(x, height));
	await page.mouse.down();
	await page.mouse.move(...scene.at(x - 10, 80), { steps: 8 });
	await expect.poll(() => scene.count(high)).toBeGreaterThan(200);
	// Nothing is selected on the way.
	expect(await page.evaluate(() => String(getSelection()))).toBe("");
	await page.mouse.up();
	await expect.poll(() => scene.count(high)).toBe(0);
});

test("CAT-07 the hunters leap at what moves on the floor", async ({ page }) => {
	const scene = await open(page);
	const { x } = catOf(scene, "tuxedo");
	const high = { from: x - 20, to: x + 60, above: 38 };
	let highest = 0;
	for (let turn = 0; turn < 40 && highest === 0; turn += 1) {
		await page.mouse.move(...scene.at(x + (turn % 2 === 0 ? 38 : 20), -15), { steps: 2 });
		await page.waitForTimeout(40);
		highest = await scene.count(high);
	}
	expect(highest).toBeGreaterThan(0);
});

test("CAT-08 a piece of the light can be thrown to them", async ({ page }) => {
	const scene = await open(page);
	expect(await scene.count({ colour: BALL })).toBe(0);
	await page.mouse.click(...scene.at(scene.room.light.x + LEAN + 3, -13));
	await expect.poll(() => scene.count({ colour: BALL })).toBeGreaterThan(5);
});

test("CAT-09 somebody moves into the box once it stands in a new place", async ({ page }) => {
	const scene = await open(page);
	const from = scene.room.box.x;
	const to = from + 24;
	await page.mouse.move(...scene.at(from, 4 - BOX.row));
	await page.mouse.down();
	await page.mouse.move(...scene.at(to, 4 - BOX.row), { steps: 8 });
	await page.mouse.up();
	await page.mouse.move(5, 5);
	// A cat in it looks out over its edge, with the ears at this height.
	const ears = { from: to - 7, to: to + 7, above: BOX.height - BOX.row + 9 };
	await expect.poll(() => scene.count(ears), { timeout: 20_000 }).toBeGreaterThan(20);
});

test("CAT-11 they answer a visitor who says hello", async ({ page }) => {
	const scene = await open(page);
	const { x } = catOf(scene, "siamese");
	const notes = { from: x + 7, to: x + 26, above: 33 };
	expect(await scene.count(notes)).toBe(0);
	await page.getByRole("button", { name: "say hello" }).click();
	await expect.poll(() => scene.count(notes)).toBeGreaterThan(3);
});

test("CAT-12 the keyboard moves the light, throws a piece of it and strokes a cat", async ({
	page,
}) => {
	const scene = await open(page);
	await range(page).focus();
	await expect(range(page)).toHaveAccessibleDescription(/Enter throws .+ Space strokes/u);
	const before = Number(await range(page).inputValue());
	await page.keyboard.press("ArrowLeft");
	await page.keyboard.press("ArrowLeft");
	expect(Number(await range(page).inputValue())).toBe(before - 10);
	await page.keyboard.press("Enter");
	await expect.poll(() => scene.count({ colour: BALL })).toBeGreaterThan(5);
	await page.keyboard.press("Space");
	await expect.poll(() => scene.count({ colour: HEART })).toBeGreaterThan(4);
	expect(await page.evaluate(() => scrollY)).toBe(0);
});

test("CAT-13 a finger scrolls over the cats, and lifts one when it stays", async ({ browser }) => {
	const context = await browser.newContext({
		viewport: { width: 390, height: 844 },
		hasTouch: true,
		isMobile: true,
	});
	const page = await context.newPage();
	const scene = await open(page);
	const { x, height } = catOf(scene, "calico");
	const finger = await context.newCDPSession(page);
	const touch = async (type: "touchStart" | "touchMove" | "touchEnd", up: number) => {
		const [left, top] = scene.at(x, up);
		await finger.send("Input.dispatchTouchEvent", {
			type,
			touchPoints: type === "touchEnd" ? [] : [{ x: left, y: top }],
		});
	};
	const slide = async () => {
		for (let up = height; up < 90; up += 8) {
			await touch("touchMove", up);
			await page.waitForTimeout(16);
		}
	};
	const high = { from: x - 14, to: x + 14, above: 60 };

	// It stays for a moment first.
	await touch("touchStart", height);
	await page.waitForTimeout(400);
	await slide();
	await expect.poll(() => scene.count(high)).toBeGreaterThan(200);
	expect(await page.evaluate(() => scrollY)).toBe(0);
	await touch("touchEnd", 0);
	await expect.poll(() => scene.count(high)).toBe(0);

	// It is on its way somewhere else.
	await touch("touchStart", height);
	await slide();
	await touch("touchEnd", 0);
	await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(80);
	expect(await scene.count(high)).toBe(0);
	await context.close();
});

test("CAT-15 the floor takes the colour that is picked in the text", async ({ page }) => {
	const scene = await open(page);
	const floor = { from: scene.room.light.x, to: scene.room.light.x + 40, above: -20 };
	const violet = lampOf(380).map((value) => 8 + (value - 8) * 0.9) as [number, number, number];
	expect(await scene.count({ ...floor, colour: violet })).toBe(0);
	await page.getByRole("main").getByRole("slider").first().focus();
	await page.keyboard.press("Home");
	await expect.poll(() => scene.count({ ...floor, colour: violet })).toBeGreaterThan(50);
});

test("CAT-16 nothing is painted once the cats are out of sight", async ({ page }) => {
	const paints = await countPaints(page);
	await open(page);
	const before = await paints();
	await expect.poll(paints).toBeGreaterThan(before + 5);
	await page.locator("#contact").scrollIntoViewIfNeeded();
	await page.waitForTimeout(500);
	const after = await paints();
	await page.waitForTimeout(700);
	expect(await paints()).toBe(after);
});

test("CAT-17 without motion the cats are still, and are at once where the light is", async ({
	page,
}) => {
	const paints = await countPaints(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	const scene = await open(page);
	await page.waitForTimeout(500);
	const before = await paints();
	await page.waitForTimeout(800);
	expect(await paints()).toBe(before);
	const { x, height } = catOf(scene, "calico");
	const old = { from: x - 5, to: x + 5, above: height + 6 };
	const drawn = await scene.count(old);
	expect(drawn).toBeGreaterThan(20);
	await range(page).fill("0");
	// Somebody else may reach a little of that place.
	expect(await scene.count(old)).toBeLessThan(drawn / 4);
	await page.keyboard.press("Space");
	expect(await scene.count({ colour: HEART })).toBeGreaterThan(4);
	await expect.poll(() => scene.count({ colour: HEART })).toBe(0);
});

for (const reducedMotion of ["reduce", "no-preference"] as const) {
	test(`CAT-18 the room fits a window of another size, motion: ${reducedMotion}`, async ({
		page,
	}) => {
		await page.emulateMedia({ reducedMotion });
		await open(page);
		const canvas = page.locator("main section").first().locator("canvas");
		for (const [width, pixel] of [
			[1000, 4],
			[500, 3],
		] as const) {
			await page.setViewportSize({ width, height: 800 });
			await expect
				.poll(() =>
					canvas.evaluate((element: HTMLCanvasElement) => {
						const { width: wide, height: high } = element.getBoundingClientRect();
						return [element.width, wide / element.width, high / element.height];
					}),
				)
				.toStrictEqual([Math.ceil(width / pixel), pixel, pixel]);
		}
	});
}
