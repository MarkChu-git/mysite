/**
 * Photographs the optical table for visitors whose browser cannot draw it, and for link previews.
 *
 * Run it against a built site after a change to the shader: `bun scripts/render-stills.ts <url>`.
 */
import { chromium } from "@playwright/test";
import sharp from "sharp";

import { GLASSES } from "../src/domain/glass.ts";

const site = process.argv[2] ?? "http://localhost:5200";
const [prism, reeds, lens] = GLASSES;
const ORDERS = [
	[prism, reeds, lens],
	[prism, lens, reeds],
	[reeds, prism, lens],
	[reeds, lens, prism],
	[lens, prism, reeds],
	[lens, reeds, prism],
] as const;

/** Only the picture: the page around it is hidden, and the picture fills the window. */
const ONLY_PICTURE = `
	header { visibility: hidden; }
	footer, main > :not(:has([data-stage])) { display: none !important; }
	section > :not(:has(canvas)) { opacity: 0; }
`;

/** The windows, the unit of the picture in them (see global.css), and how many of those it is tall. */
const SHAPES = [
	{ folder: "", width: 1890, height: 1000, unit: 220, tall: 2.86, scale: 1 },
	{ folder: "tall/", width: 900, height: 1000, unit: 130, tall: 3.85, scale: 1.5 },
] as const;

const browser = await chromium.launch({
	...(process.env["CHROMIUM_PATH"] === undefined
		? { channel: "chromium" }
		: { executablePath: process.env["CHROMIUM_PATH"] }),
	args: [
		"--enable-unsafe-webgpu",
		"--enable-features=Vulkan",
		"--use-vulkan=swiftshader",
		"--use-angle=vulkan",
		"--use-webgpu-adapter=swiftshader",
		"--ignore-gpu-blocklist",
	],
});

const photograph = async (
	order: (typeof ORDERS)[number],
	{ width, height, scale }: { width: number; height: number; scale: number },
	style = "",
): Promise<{ picture: Buffer; top: number }> => {
	const context = await browser.newContext({
		viewport: { width, height },
		deviceScaleFactor: scale,
		reducedMotion: "reduce",
		bypassCSP: true,
	});
	const page = await context.newPage();
	await page.goto(site);
	await page.addStyleTag({ content: ONLY_PICTURE + style });
	await page.locator("main canvas").first().waitFor({ state: "attached" });
	// Sent to the left one by one, the last first, the pieces end up in this order.
	for (const glass of order.toReversed()) {
		const piece = page.locator(`[data-stage="${glass}"] button`);
		await piece.press("ArrowLeft");
		await piece.press("ArrowLeft");
	}
	// The picture is smoothed over a number of frames, and software rendering is slow.
	await page.locator("main canvas[data-rest]").waitFor({ timeout: 120_000 });
	await page.waitForTimeout(1500);
	const box = await page.locator("main canvas").first().boundingBox();
	const picture = await page.screenshot({ timeout: 90_000 });
	await context.close();
	return { picture, top: box?.y ?? 0 };
};

const only = process.argv[3];
for (const order of ORDERS) {
	const file = order.join("-");
	if (only !== undefined && !file.includes(only)) {
		continue;
	}
	for (const { folder, unit, tall, ...shape } of SHAPES) {
		const { picture, top } = await photograph(order, shape);
		await sharp(picture)
			.extract({
				left: 0,
				top: Math.round(Math.max(0, top) * shape.scale),
				width: shape.width * shape.scale,
				height: Math.round((unit * tall + Math.min(0, top)) * shape.scale),
			})
			.extend({ top: Math.round(Math.max(0, -top) * shape.scale), background: "#080808" })
			.avif({ quality: 58, effort: 6 })
			.toFile(`public/stage/${folder}${file}.avif`);
		console.log(folder + file);
	}
}

if (only === undefined || only === "share") {
	const { picture } = await photograph(
		ORDERS[0],
		{ width: 1200, height: 630, scale: 1 },
		":root { --unit: 187px !important; } main > section { margin-block: 1rem 0 !important; }",
	);
	await sharp(picture).jpeg({ quality: 88, mozjpeg: true }).toFile("public/share.jpg");
	console.log("share");
}
await browser.close();
