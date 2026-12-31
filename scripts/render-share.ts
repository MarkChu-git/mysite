/**
 * Films the cats for whoever is sent a link to the site: a picture of them in the light, and a
 * short film in which they run after it, in each language and for each colour of light. The server
 * then draws by lot whose light a link is shown in.
 *
 * Run it after a change to the cats or to the title: `bun run share [colour]`. It needs ffmpeg.
 */
import { mkdirSync } from "node:fs";

import { chromium } from "@playwright/test";
import sharp from "sharp";

import en from "../messages/en.json" with { type: "json" };
import zh from "../messages/zh.json" with { type: "json" };
import { act, furnish, tick, TICKS_PER_SECOND, type Room } from "../src/domain/clowder.ts";
import { COLOURS, type Colour } from "../src/domain/colours.ts";
import { BELOW, emptyPicture, lampOf, paintRoom } from "../src/scene/cats/room.ts";

const WIDTH = 1200;
const HEIGHT = 630;
/** How large a pixel of the cats is. */
const PIXEL = 5;
const SECONDS = 9;

/** The middle of each colour. */
const LIGHTS: Readonly<Record<Colour, number>> = {
	violet: 420,
	blue: 465,
	cyan: 495,
	green: 532,
	yellow: 574,
	orange: 592,
	red: 650,
};

/** When the light goes where. It ends where it began. */
const JOURNEY: Readonly<Record<number, number>> = {
	[TICKS_PER_SECOND * 1]: 0.3,
	[Math.round(TICKS_PER_SECOND * 4.2)]: 0.66,
};

/** Every moment of the film. */
const story = (): readonly Room[] => {
	const rooms = [furnish(WIDTH / PIXEL, "wide")];
	for (let moment = 1; moment < TICKS_PER_SECOND * SECONDS; moment += 1) {
		const before = rooms.at(-1) ?? furnish(WIDTH / PIXEL, "wide");
		const to = JOURNEY[moment];
		rooms.push(tick(to === undefined ? before : act(before, { type: "light", to })));
	}
	return rooms;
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
		body { width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; color: #f4f4f2; font-family: Geist, Chinese; }
		div { position: absolute; left: 72px; top: 60px; }
		h1 { margin-inline-start: -6px; font-size: 116px; font-weight: 640; line-height: 1; letter-spacing: -0.05em; }
		p { margin-block-start: 18px; font-size: 38px; font-weight: 500; line-height: 1.2; letter-spacing: -0.02em; color: #a9a9a4; }
	</style>
	<div><h1>${name}</h1><p>${what.charAt(0).toUpperCase()}${what.slice(1)}</p></div>`;
};

/** The words, with nothing behind them. */
const words = async (title: string) => {
	const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
	await page.setContent(document(title));
	await page.evaluate(() => globalThis.document.fonts.ready);
	const picture = await page.screenshot({ omitBackground: true });
	await page.close();
	return picture;
};

const frameOf = async (room: Room, colour: Colour, text: Buffer) => {
	const size = { width: WIDTH / PIXEL, height: HEIGHT / PIXEL };
	const picture = emptyPicture(size.width, size.height);
	paintRoom(picture, room, { floor: size.height - BELOW, light: lampOf(LIGHTS[colour]) });
	const cats = await sharp(Buffer.from(picture.data.buffer), { raw: { ...size, channels: 4 } })
		.resize(WIDTH, HEIGHT, { kernel: "nearest" })
		.png({ compressionLevel: 1 })
		.toBuffer();
	return sharp({ create: { width: WIDTH, height: HEIGHT, channels: 3, background: "#080808" } })
		.composite([{ input: text }, { input: cats }])
		.removeAlpha();
};

const film = async (locale: string, text: Buffer, colour: Colour) => {
	const file = `public/share/${locale}-${colour}`;
	const [first] = rooms;
	if (!first) {
		throw new Error("The film has no beginning");
	}
	const opening = await frameOf(first, colour, text);
	await opening
		.jpeg({ quality: 86, mozjpeg: true, chromaSubsampling: "4:4:4" })
		.toFile(`${file}.jpg`);
	const encoder = Bun.spawn(
		// Most players only know this kind of colour, and start sooner with the index in front.
		`ffmpeg -loglevel error -y -f rawvideo -pix_fmt rgb24 -s ${WIDTH}x${HEIGHT} -framerate ${TICKS_PER_SECOND} -i - -c:v libx264 -preset slow -crf 24 -pix_fmt yuv420p -movflags +faststart ${file}.mp4`.split(
			" ",
		),
		{ stdin: "pipe" },
	);
	for (const room of rooms) {
		const frame = await frameOf(room, colour, text);
		void encoder.stdin.write(await frame.raw().toBuffer());
		await encoder.stdin.flush();
	}
	await encoder.stdin.end();
	if ((await encoder.exited) !== 0) {
		throw new Error(`ffmpeg could not make ${file}.mp4`);
	}
	console.log(file);
};

const only = process.argv[2];
mkdirSync("public/share", { recursive: true });
const browser = await chromium.launch(
	process.env["CHROMIUM_PATH"] === undefined
		? {}
		: { executablePath: process.env["CHROMIUM_PATH"] },
);
const [english, inChinese] = await Promise.all([words(en.page_title), words(zh.page_title)]);
await browser.close();
const rooms = story();

for (const colour of COLOURS) {
	if (only === undefined || only === colour) {
		await Promise.all([film("en", english, colour), film("zh", inChinese, colour)]);
	}
}
