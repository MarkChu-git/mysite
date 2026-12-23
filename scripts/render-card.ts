/**
 * Prints both sides of the student card as pictures. It takes after the real card of Monash
 * University, but can not pass for one: where that has a number, a portrait, a barcode and a date,
 * this has light and a year of work.
 *
 * Run it after a change to the card or to the year: `bun run card`.
 */
import { chromium } from "@playwright/test";
import sharp from "sharp";

import data from "#data/contributions.json" with { type: "json" };

import { weeks } from "../src/domain/contributions.ts";
import { toRgb } from "../src/domain/spectrum.ts";

const WIDTH = 1080;
const HEIGHT = 768;
const BLUE = "#1d4f9c";
const INK = "#1b2233";

const base64 = async (path: string) =>
	Buffer.from(await Bun.file(path).arrayBuffer()).toString("base64");
const font = await base64(
	"node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2",
);
const svg = async (path: string) => `data:image/svg+xml;base64,${await base64(path)}`;
const crest = await svg("scripts/monash/crest.svg");
const crestReversed = await svg("public/monash.svg");
const wordmark = await svg("scripts/monash/wordmark.svg");

/** The two words of the university's own lettering, one above the other as on its cards. */
const lettering = `
	<svg class="lettering" viewBox="0 0 180 81">
		<svg width="180" height="38" viewBox="52.4 0 180 38"><image href="${wordmark}" width="408" height="45.7" /></svg>
		<svg y="36" width="180" height="45.7" viewBox="241.4 0 180 45.7"><image href="${wordmark}" width="408" height="45.7" /></svg>
	</svg>`;

/**
 * The tall M of the real card, as thin clear glass. White light goes in on the left, opens inside
 * the letter, and bends once more on its way out.
 */
const LEFT = 716;
const RIGHT = LEFT + 212;
const M = `M${LEFT} 100h82l24 164 24-164h82v488h-58l-15-190-16 190h-34l-16-190-15 190h-58z`;
const ENTRY = 334;
const LINES = 110;
const beam = Array.from({ length: LINES }, (_, index) => {
	const share = index / (LINES - 1);
	const [red, green, blue] = toRgb(668 - share * (668 - 412)).map((part) => Math.round(part * 240));
	// The eye sees both ends of the spectrum fade.
	const strength = Math.sin(Math.PI * share) ** 0.7;
	const inside = ENTRY - 6 + (share - 0.5) * 66;
	const outside = ENTRY - 2 + (share - 0.5) * 330;
	return `<path d="M${LEFT} ${ENTRY} ${RIGHT} ${inside.toFixed(1)} 1100 ${outside.toFixed(1)}" stroke="rgb(${red} ${green} ${blue})" opacity="${strength.toFixed(3)}" />`;
}).join("");

/** What is a barcode on the real card is the year on this one: a bar for each week. */
const year = (height: number) => {
	const all = weeks(data);
	const most = Math.max(...all.map(({ count }) => count));
	return all
		.map(({ count }, index) => {
			const tall = 6 + Math.sqrt(count / most) * (height - 6);
			return `<rect x="${index * 9}" y="${(height - tall).toFixed(1)}" width="4.5" height="${tall.toFixed(1)}" />`;
		})
		.join("");
};

const front = `
	<svg class="all" viewBox="0 0 ${WIDTH} ${HEIGHT}">
		<linearGradient id="glass" x1="0" y1="0" x2="0.6" y2="1"><stop stop-color="${BLUE}" stop-opacity=".42"/><stop offset=".5" stop-color="#4d9be8" stop-opacity=".16"/><stop offset="1" stop-color="#2f78d0" stop-opacity=".36"/></linearGradient>
		<linearGradient id="edge" x1="0" y1="0" x2="0.6" y2="1"><stop stop-color="${BLUE}" stop-opacity=".95"/><stop offset=".55" stop-color="${BLUE}" stop-opacity=".5"/><stop offset="1" stop-color="${BLUE}" stop-opacity=".8"/></linearGradient>
		<linearGradient id="in" gradientUnits="userSpaceOnUse" x1="60" x2="${LEFT}"><stop stop-color="${INK}" stop-opacity="0"/><stop offset="1" stop-color="${INK}" stop-opacity=".8"/></linearGradient>
		<path d="${M}" fill="url(#glass)" />
		<g class="glow">${beam}</g><g class="beam">${beam}</g>
		<path d="${M}" fill="none" stroke="url(#edge)" stroke-width="1.6" />
		<path d="M60 362 ${LEFT} ${ENTRY}" stroke="url(#in)" stroke-width="2" fill="none" />
	</svg>
	<header><img src="${crest}" alt="">${lettering}</header>
	<div class="who"><p>Hanyang</p><h1>Chu</h1><span>Computer science<i></i>STUDENT</span></div>
	<svg class="year" viewBox="0 0 472.5 84" preserveAspectRatio="none" fill="#111">${year(84)}</svg>`;
const back = `
	<svg class="all" viewBox="0 0 ${WIDTH} ${HEIGHT}">
		<rect width="${WIDTH}" height="${HEIGHT}" fill="${BLUE}" /><path d="M0 300 1080 560V768H0Z" fill="#23599f" />
		<path d="M520 425 1080 120V560Z" fill="#2f78bd" /><path d="M760 483 1080 560V768H900Z" fill="#2a6bb2" /><path d="M0 0H560L0 420Z" fill="#1a4790" />
	</svg>
	<img class="reversed" src="${crestReversed}" alt="">
	<footer><p>If you find this,</p><h2>say hello.</h2><p>hello@mail.markchu.work</p></footer>`;

const style = `
	@font-face { font-family: Geist; src: url(data:font/woff2;base64,${font}) format("woff2"); font-weight: 100 900; }
	* { margin: 0; box-sizing: border-box; }
	body { position: relative; width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; color: ${INK};
		background: linear-gradient(150deg, #fdfdfc, #eceded); font-family: Geist, sans-serif; }
	.all { position: absolute; inset: 0; }
	.beam, .glow { fill: none; }
	.beam { stroke-width: 1.8; }
	.glow { stroke-width: 9; filter: blur(16px); opacity: 0.35; }
	header { position: absolute; top: 112px; left: 64px; display: flex; align-items: flex-start; gap: 22px; }
	header img { height: 150px; }
	.lettering { width: 312px; height: 140px; }
	.who { position: absolute; left: 66px; top: 396px; font-size: 45px; line-height: 1.16; letter-spacing: -0.015em; }
	.who p { font-weight: 380; }
	.who h1 { font-size: inherit; font-weight: 760; }
	.who span { display: flex; align-items: center; gap: 18px; margin-top: 18px; font-size: 31px; font-weight: 420; letter-spacing: -0.01em; }
	.who i { width: 2px; height: 34px; background: #8b93a3; }
	.year { position: absolute; left: 66px; bottom: 52px; width: ${RIGHT - 66}px; height: 84px; }
	.reversed { position: absolute; right: 72px; top: 96px; height: 250px; }
	footer { position: absolute; left: 66px; bottom: 60px; color: #fff; font-size: 34px; font-weight: 480; }
	h2 { margin-block: 2px 14px; font-size: 104px; line-height: 1.05; font-weight: 680; letter-spacing: -0.045em; }
`;

const browser = await chromium.launch(
	process.env["CHROMIUM_PATH"] === undefined
		? {}
		: { executablePath: process.env["CHROMIUM_PATH"] },
);
const page = await browser.newPage({
	viewport: { width: WIDTH, height: HEIGHT },
	deviceScaleFactor: 2,
});
for (const [name, body] of Object.entries({ front, back })) {
	await page.setContent(`<style>${style}</style>${body}`);
	await page.evaluate(() => document.fonts.ready);
	await sharp(await page.screenshot())
		.webp({ quality: 90 })
		.toFile(`public/card/${name}.webp`);
}
await browser.close();
