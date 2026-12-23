/**
 * The two scenes with WebGPU, drawn in software. These tests look at pixels and at the graphics
 * API.
 */
import type { Page } from "@playwright/test";
import sharp from "sharp";

import { GLASSES } from "../../src/domain/glass.ts";
import { expect, glassOrder, open as openPage, test } from "./setup.ts";

interface Counters {
	frames: number;
	devices: GPUDevice[];
	textures: number;
	buffers: number;
}
declare global {
	var gpu: Counters;
}

/** Counts what the page asks of WebGPU, and keeps hold of the devices. */
test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => {
		globalThis.gpu = { frames: 0, devices: [], textures: 0, buffers: 0 };
		const { requestDevice } = GPUAdapter.prototype;
		GPUAdapter.prototype.requestDevice = async function request(...args) {
			const device = await requestDevice.apply(this, args);
			gpu.devices.push(device);
			return device;
		};
		const { submit } = GPUQueue.prototype;
		GPUQueue.prototype.submit = function count(...args) {
			gpu.frames += 1;
			submit.apply(this, args);
		};
		for (const [kind, make, Kind] of [
			["textures", "createTexture", GPUTexture],
			["buffers", "createBuffer", GPUBuffer],
		] as const) {
			const create = GPUDevice.prototype[make] as (options: unknown) => object;
			Object.defineProperty(GPUDevice.prototype, make, {
				value(this: GPUDevice, options: unknown) {
					gpu[kind] += 1;
					return create.call(this, options);
				},
			});
			const { destroy } = Kind.prototype;
			Kind.prototype.destroy = function release() {
				gpu[kind] -= 1;
				destroy.call(this);
			};
		}
	});
});

/** Opens the page with the glass in the window. The bar at the top stays clear of it. */
const open = async (page: Page) => {
	await openPage(page);
	await page.locator("main ol").evaluate((table) => {
		scrollTo({ top: table.getBoundingClientRect().top + scrollY - 64, behavior: "instant" });
	});
};

const live = (page: Page) =>
	page.locator("main canvas").first().waitFor({ state: "attached", timeout: 60_000 });
const settled = (page: Page) =>
	page.locator("main canvas[data-rest]").first().waitFor({ state: "attached", timeout: 90_000 });
const frames = (page: Page) => page.evaluate(() => gpu.frames);

interface Pixels {
	readonly width: number;
	readonly height: number;
	/** How far a pixel is from grey, from 0 to 255, and how bright it is. */
	readonly at: (x: number, y: number) => { readonly colour: number; readonly light: number };
}
const look = async (page: Page, height = 330): Promise<Pixels> => {
	const { width } = page.viewportSize()!;
	const top = await page
		.locator("main canvas")
		.first()
		.evaluate((canvas) => canvas.getBoundingClientRect().top);
	const shot = await page.screenshot({
		clip: { x: 0, y: Math.max(64, top), width, height },
		timeout: 60_000,
	});
	const { data, info } = await sharp(shot)
		.removeAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	return {
		width: info.width,
		height: info.height,
		at: (x, y) => {
			const start = (y * info.width + x) * 3;
			const rgb = [data[start] ?? 0, data[start + 1] ?? 0, data[start + 2] ?? 0];
			return { colour: Math.max(...rgb) - Math.min(...rgb), light: Math.max(...rgb) };
		},
	};
};
/** How much colour there is within 70 pixels of a column. */
const colourNear = ({ width, height, at }: Pixels, column: number): number => {
	let sum = 0;
	for (let y = 0; y < height; y += 2) {
		for (let x = Math.max(0, Math.round(column) - 70); x < Math.min(width, column + 70); x += 2) {
			const { colour } = at(x, y);
			sum += colour > 70 ? colour : 0;
		}
	}
	return sum;
};
/** Which piece makes the most colour. Of the three, that has to be the prism. */
const mostColourful = async (page: Page): Promise<string> => {
	const picture = await look(page);
	const all = await Promise.all(
		GLASSES.map(async (name) => ({
			name,
			colour: colourNear(picture, await middleOf(page, name)),
		})),
	);
	return all.toSorted((one, other) => other.colour - one.colour)[0]!.name;
};
const middleOf = async (page: Page, glass: string) => {
	const box = (await page.locator(`li[data-stage="${glass}"]`).boundingBox())!;
	return box.x + box.width / 2;
};

test("STAGE-03 STAGE-04 STAGE-08 the glass stands where the page says, and colour stays inside the glass", async ({
	page,
}) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await open(page);
	await settled(page);
	const picture = await look(page);
	expect(await mostColourful(page)).toBe("prism");
	const slots = await Promise.all(GLASSES.map((name) => middleOf(page, name)));
	let strays = 0;
	for (let y = 0; y < picture.height; y += 2) {
		for (let x = 0; x < picture.width; x += 2) {
			const isNearGlass = slots.some((slot) => Math.abs(slot - x) < 100);
			strays += !isNearGlass && picture.at(x, y).colour > 32 ? 1 : 0;
		}
	}
	expect(strays).toBeLessThan(20);

	// At rest nothing more is drawn.
	const before = await frames(page);
	await page.waitForTimeout(1500);
	expect(await frames(page)).toBe(before);

	await page.getByRole("button", { name: /^Prism/u }).press("ArrowRight");
	await page.getByRole("button", { name: /^Prism/u }).press("ArrowRight");
	await expect.poll(() => middleOf(page, "prism")).toBeGreaterThan(slots[1]!);
	await settled(page);
	await expect
		.poll(() => mostColourful(page), { timeout: 60_000, intervals: [3000] })
		.toBe("prism");
});

test("STAGE-08 a picture at rest is drawn again when the window changes", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await open(page);
	await settled(page);
	const before = await frames(page);
	await page.setViewportSize({ width: 800, height: 600 });
	await expect.poll(() => frames(page), { timeout: 60_000 }).toBeGreaterThan(before);
	await settled(page);
	expect(await mostColourful(page)).toBe("prism");
});

test("STAGE-07 nothing is drawn once the glass is out of sight", async ({ page }) => {
	await open(page);
	await live(page);
	await expect.poll(() => frames(page), { timeout: 60_000 }).toBeGreaterThan(3);
	await page.locator("#contact").scrollIntoViewIfNeeded();
	// Everything that was under way ends, and then there is silence.
	await expect
		.poll(
			async () => {
				const before = await frames(page);
				await page.waitForTimeout(1200);
				return (await frames(page)) - before;
			},
			{ timeout: 60_000 },
		)
		.toBe(0);
});

test("STAGE-06 a lost graphics card leaves a picture and a page that works", async ({ page }) => {
	await open(page);
	await live(page);
	await expect.poll(() => frames(page), { timeout: 60_000 }).toBeGreaterThan(3);
	await page.evaluate(() => {
		for (const device of gpu.devices) {
			device.destroy();
		}
	});
	await expect(page.locator("main picture img")).toBeVisible();
	await page.getByRole("button", { name: /^Prism/u }).click();
	expect(await glassOrder(page)).toStrictEqual(["reeds", "prism", "lens"]);
});

test("STAGE-05 a browser that refuses to give a device gets the picture", async ({ page }) => {
	await page.addInitScript(() => {
		GPUAdapter.prototype.requestDevice = () => Promise.reject(new Error("refused"));
	});
	await open(page);
	await expect(page.locator("main picture img")).toBeVisible({ timeout: 30_000 });
});

test("STAGE-09 going away and coming back leaves nothing behind", async ({ page }) => {
	await open(page);
	const visit = async (path: string) => {
		await page.evaluate((to) => {
			history.pushState({}, "", to);
			dispatchEvent(new PopStateEvent("popstate"));
		}, path);
	};
	/** Devices that still hold memory. A destroyed device takes all that it made with it. */
	const alive = () =>
		page.evaluate(async () => {
			const states = await Promise.all(
				gpu.devices.map((device) =>
					Promise.race([
						device.lost.then(() => 0),
						new Promise<number>((resolve) => {
							setTimeout(resolve, 100, 1);
						}),
					]),
				),
			);
			return states.reduce((sum, state) => sum + state, 0);
		});
	for (let turn = 1; turn <= 3; turn += 1) {
		await live(page);
		const drawn = await frames(page);
		await expect.poll(() => frames(page), { timeout: 60_000 }).toBeGreaterThan(drawn + 2);
		expect(await alive()).toBeGreaterThan(0);
		await visit("/nowhere");
		await expect(page.locator("main canvas")).toHaveCount(0);
		// A device that was still starting is released as soon as it arrives.
		await expect.poll(alive, { timeout: 20_000 }).toBe(0);
		await visit("/");
	}
});

test("GRAIN-04 GRAIN-05 noise turns into lines of days while the page scrolls, and a pointer stirs it", async ({
	page,
}) => {
	await open(page);
	const heading = page.getByRole("heading", { name: /Every day of making/u });
	const top = await heading.evaluate((element) => element.closest("section")!.offsetTop);
	const height = await heading.evaluate((element) => element.closest("section")!.offsetHeight);
	const to = async (part: number) => {
		await page.evaluate(
			(y) => {
				scrollTo({ top: y, behavior: "instant" });
			},
			top + part * (height - 600),
		);
		await page.waitForTimeout(2500);
	};
	const spread = async () => {
		const shot = await page.screenshot({ timeout: 60_000 });
		const { data, info } = await sharp(shot)
			.removeAlpha()
			.raw()
			.toBuffer({ resolveWithObject: true });
		const columns = Array.from({ length: info.width }, () => 0);
		let colour = 0;
		// Below the text: how much of the light is in few columns, and how much of it has colour.
		for (let y = 260; y < info.height; y += 1) {
			for (let x = 0; x < info.width; x += 1) {
				const start = (y * info.width + x) * 3;
				const rgb = [data[start] ?? 0, data[start + 1] ?? 0, data[start + 2] ?? 0];
				columns[x]! += Math.max(...rgb) > 90 ? 1 : 0;
				colour += Math.max(...rgb) - Math.min(...rgb) > 60 ? 1 : 0;
			}
		}
		const sum = (list: readonly number[]) => list.reduce((one, other) => one + other, 0);
		const fullest = columns.toSorted((one, other) => other - one).slice(0, info.width / 10);
		return { gathered: sum(fullest) / sum(columns), colour };
	};
	await to(0.02);
	await expect(page.locator("main canvas")).toHaveCount(2, { timeout: 30_000 });
	await page.waitForTimeout(3000);
	const noise = await spread();
	await to(1);
	const year = await spread();
	// Noise is everywhere. In a year most of the light belongs to a few busy days.
	expect(year.gathered).toBeGreaterThan(noise.gathered * 1.5);
	expect(year.colour).toBeLessThan(40);
	const box = (await page
		.locator("#days svg[preserveAspectRatio='none']")
		.first()
		.locator("..")
		.boundingBox())!;
	for (let step = 0; step < 14; step += 1) {
		await page.mouse.move(box.x + box.width * (0.7 + step * 0.012), box.y + box.height / 2);
		await page.waitForTimeout(60);
	}
	const stirred = await spread();
	expect(stirred.colour).toBeGreaterThan(year.colour + 80);
	await page.mouse.move(5, 5);
	await expect.poll(async () => (await spread()).colour, { timeout: 60_000 }).toBeLessThan(60);
});
