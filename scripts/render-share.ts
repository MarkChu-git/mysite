/**
 * Draws the flower that the site is named after, for whoever is sent a link to it: a picture and a
 * short film in which it follows the light, in each language and for each colour of light. The
 * server then draws by lot whose light a link is shown in.
 *
 * Run it after a change to the flower or to the title: `bun run share [colour]`. It needs ffmpeg.
 */
import { mkdirSync } from "node:fs";

import { chromium } from "@playwright/test";
import sharp from "sharp";

import en from "../messages/en.json" with { type: "json" };
import zh from "../messages/zh.json" with { type: "json" };
import { blossom, PETALS } from "../src/domain/blossom.ts";
import { COLOURS, type Colour } from "../src/domain/colours.ts";
import { toRgb } from "../src/domain/spectrum.ts";

const WIDTH = 1200;
const HEIGHT = 630;
const FPS = 24;
const SECONDS = 6;

/** The middle of each colour. */
const LIGHTS: Readonly<Record<Colour, number>> = {
	violet: 420,
	blue: 465,
	cyan: 495,
	green: 532,
	yellow: 578,
	orange: 604,
	red: 650,
};

/** Up and to the left, where the text begins, which is also where the film starts and ends. */
const SUN = -2.46;
/** The light goes down one side, up over the top, and back. */
const sunAt = (part: number) => SUN + Math.sin(part * 2 * Math.PI) * 1.15;

const LARGE = { dots: 1500, size: 0.66, x: 908, y: 322, radius: 330, turned: 0.32 };

type Rgb = readonly [number, number, number];

const mix = (from: Rgb, to: Rgb, part: number): Rgb => [
	from[0] + (to[0] - from[0]) * part,
	from[1] + (to[1] - from[1]) * part,
	from[2] + (to[2] - from[2]) * part,
];

const NIGHT: Rgb = [74, 40, 158];
const PETAL: Rgb = [132, 66, 236];
const HELIOTROPE: Rgb = [214, 104, 255];
const WHITE: Rgb = [255, 248, 236];

/** From the side in the dark to the one in the light: the violet of the flower, then the light. */
const shades = (nm: number): readonly Rgb[] => {
	const [red, green, blue] = toRgb(nm);
	const light: Rgb = [red * 255, green * 255, blue * 255];
	return [
		NIGHT,
		PETAL,
		mix(HELIOTROPE, light, 0.3),
		mix(light, WHITE, 0.35),
		mix(light, WHITE, 0.85),
	];
};

const between = (colours: readonly Rgb[], place: number): Rgb => {
	const at = place * (colours.length - 1);
	const index = Math.min(colours.length - 2, Math.floor(at));
	return mix(colours[index] ?? NIGHT, colours[index + 1] ?? WHITE, at - index);
};

interface Flower {
	readonly dots: number;
	/** How large the dots are for the room they have. */
	readonly size: number;
	readonly x: number;
	readonly y: number;
	readonly radius: number;
	/** How far it can turn its head. */
	readonly turned: number;
	/** The colour of the light, in nanometres. */
	readonly nm: number;
}

interface Circle {
	readonly x: number;
	readonly y: number;
	readonly r: number;
	readonly fill: string;
	readonly opacity: number;
}

/** The flower with the light on one side of it. `sun` is where that is, as an angle. */
const flower = (
	{ dots, size, x, y, radius, turned, nm }: Flower,
	sun: number,
): readonly Circle[] => {
	const colours = shades(nm);
	const [across, down] = [Math.cos(sun), Math.sin(sun)];
	return blossom(dots).map((dot) => {
		const seam = (1 - Math.abs(Math.cos((Math.atan2(dot.y, dot.x) * PETALS) / 2))) ** 2;
		const heart = dot.height ** 9;
		const facing = dot.x * across + dot.y * down;
		const light = Math.min(
			1,
			Math.max(0.03, 0.42 + facing * 0.62 + heart * 0.6 - seam * (1 - heart) * 0.26),
		);
		return {
			x: x + (dot.x + across * dot.height * turned) * radius,
			y: y + (dot.y + down * dot.height * turned) * radius,
			r: dot.size * radius * size * (0.5 + 0.5 * light),
			fill: `rgb(${between(colours, light).map(Math.round).join(" ")})`,
			opacity: 0.26 + 0.74 * light,
		};
	});
};

const base64 = async (path: string) =>
	Buffer.from(await Bun.file(path).arrayBuffer()).toString("base64");
const geist = await base64(
	"node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2",
);
const chinese = await base64("src/fonts/source-han-sans.woff2");

const document = (title: string) => {
	const [name = "", what = ""] = title.split(/, |，/u);
	return `
	<style>
		@font-face { font-family: Geist; src: url(data:font/woff2;base64,${geist}); font-weight: 100 900; unicode-range: U+0-2FF; }
		@font-face { font-family: Chinese; src: url(data:font/woff2;base64,${chinese}); font-weight: 400 700; }
		* { margin: 0; }
		body { position: relative; width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; color: #f4f4f2; background: #080808; font-family: Geist, Chinese; }
		canvas { position: absolute; inset: 0; }
		div { position: absolute; left: 72px; bottom: 66px; }
		h1 { margin-inline-start: -6px; font-size: 112px; font-weight: 620; line-height: 1; letter-spacing: -0.05em; }
		p { margin-block-start: 22px; font-size: 38px; font-weight: 480; line-height: 1.2; letter-spacing: -0.02em; color: #a9a9a4; }
	</style>
	<canvas width="${WIDTH}" height="${HEIGHT}"></canvas>
	<div><h1>${name}</h1><p>${what.charAt(0).toUpperCase()}${what.slice(1)}</p></div>`;
};

const paint = (circles: readonly Circle[]) => {
	const canvas = globalThis.document.querySelector("canvas");
	const context = canvas?.getContext("2d");
	const layer = new OffscreenCanvas(canvas?.width ?? 0, canvas?.height ?? 0);
	const dots = layer.getContext("2d");
	if (!context || !dots) {
		throw new Error("There is nothing to draw on");
	}
	for (const { x, y, r, fill, opacity } of circles) {
		dots.globalAlpha = opacity;
		dots.fillStyle = fill;
		dots.beginPath();
		dots.arc(x, y, r, 0, 7);
		dots.fill();
	}
	context.clearRect(0, 0, layer.width, layer.height);
	// First its glow, then the flower itself.
	for (const [filter, strength] of [
		["blur(16px)", 0.75],
		["none", 1],
	] as const) {
		context.filter = filter;
		context.globalAlpha = strength;
		context.drawImage(layer, 0, 0);
	}
};

const only = process.argv[2];
mkdirSync("public/share", { recursive: true });
const browser = await chromium.launch(
	process.env["CHROMIUM_PATH"] === undefined
		? {}
		: { executablePath: process.env["CHROMIUM_PATH"] },
);

const film = async (locale: string, title: string, colour: Colour) => {
	const large = { ...LARGE, nm: LIGHTS[colour] };
	const file = `public/share/${locale}-${colour}`;
	const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
	await page.setContent(document(title));
	await page.evaluate(() => globalThis.document.fonts.ready);
	await page.evaluate(paint, flower(large, SUN));
	await sharp(await page.screenshot())
		.jpeg({ quality: 84, mozjpeg: true, chromaSubsampling: "4:4:4" })
		.toFile(`${file}.jpg`);
	const encoder = Bun.spawn(
		// Most players only know this kind of colour, and start sooner with the index in front.
		`ffmpeg -loglevel error -y -f image2pipe -framerate ${FPS} -c:v mjpeg -i - -c:v libx264 -preset slow -crf 28 -pix_fmt yuv420p -movflags +faststart ${file}.mp4`.split(
			" ",
		),
		{ stdin: "pipe" },
	);
	for (let frame = 0; frame < FPS * SECONDS; frame += 1) {
		await page.evaluate(paint, flower(large, sunAt(frame / (FPS * SECONDS))));
		void encoder.stdin.write(await page.screenshot({ type: "jpeg", quality: 95 }));
		await encoder.stdin.flush();
	}
	await encoder.stdin.end();
	if ((await encoder.exited) !== 0) {
		throw new Error(`ffmpeg could not make ${file}.mp4`);
	}
	await page.close();
	console.log(file);
};

for (const colour of COLOURS) {
	if (only === undefined || only === colour) {
		await Promise.all([film("en", en.page_title, colour), film("zh", zh.page_title, colour)]);
	}
}
await browser.close();
