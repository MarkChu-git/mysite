/**
 * The grains of light, drawn with WebGPU in software. These tests look at pixels and at the
 * graphics API.
 */
import type { Page } from "@playwright/test";
import sharp from "sharp";

import { expect, open as openPage, test } from "./setup.ts";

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

/** Opens the page with the grains in the window. */
const open = async (page: Page) => {
	await openPage(page);
	await goToDays(page);
};
const goToDays = (page: Page) =>
	page.locator("#days").evaluate((section) => {
		section.scrollIntoView({ behavior: "instant" });
	});

const canvas = (page: Page) => page.locator("#days canvas");
const still = (page: Page) =>
	page.locator("#days svg[preserveAspectRatio='none']").filter({ visible: true });
const frames = (page: Page) => page.evaluate(() => gpu.frames);
const isDrawing = async (page: Page) => {
	const before = await frames(page);
	await expect.poll(() => frames(page), { timeout: 60_000 }).toBeGreaterThan(before + 2);
};

test("GRAIN-13 at rest nothing more is drawn, until the window changes", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await open(page);
	await expect.poll(() => frames(page), { timeout: 60_000 }).toBeGreaterThan(0);
	await page.waitForTimeout(1500);
	const before = await frames(page);
	await page.waitForTimeout(1500);
	expect(await frames(page)).toBe(before);
	await page.setViewportSize({ width: 800, height: 600 });
	await goToDays(page);
	await expect.poll(() => frames(page), { timeout: 60_000 }).toBeGreaterThan(before);
});

test("GRAIN-12 nothing is drawn once the grains are out of sight", async ({ page }) => {
	await open(page);
	await isDrawing(page);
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

test("GRAIN-11 a lost graphics card leaves the finished lines and a page that works", async ({
	page,
}) => {
	await open(page);
	await isDrawing(page);
	await page.evaluate(() => {
		for (const device of gpu.devices) {
			device.destroy();
		}
	});
	await expect(still(page)).toHaveCSS("opacity", "1");
	await page.getByRole("banner").getByRole("link", { name: "Colour" }).click();
	await expect(page).toHaveURL(/#light$/u);
});

test("GRAIN-10 a browser that refuses to give a device gets the finished lines", async ({
	page,
}) => {
	await page.addInitScript(() => {
		GPUAdapter.prototype.requestDevice = () => Promise.reject(new Error("refused"));
	});
	await open(page);
	await page.waitForTimeout(3000);
	await expect(still(page)).toHaveCSS("opacity", "1");
});

test("GRAIN-14 going away and coming back leaves nothing behind", async ({ page }) => {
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
		await goToDays(page);
		await expect(canvas(page)).toBeAttached();
		await isDrawing(page);
		expect(await alive()).toBeGreaterThan(0);
		await visit("/nowhere");
		await expect(page.locator("main canvas")).toHaveCount(0);
		// A device that was still starting is released as soon as it arrives.
		await expect.poll(alive, { timeout: 20_000 }).toBe(0);
		await visit("/");
		await expect(page.locator("#days")).toBeAttached();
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
	await expect(canvas(page)).toBeAttached({ timeout: 30_000 });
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
