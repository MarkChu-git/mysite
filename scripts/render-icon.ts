/**
 * Draws the icon of the site: the flower that it is named after, with the light on one side. The
 * one for the tab of a browser fills it, and the one for the first screen of a phone has a dark
 * ground.
 *
 * Run it after a change to the icon: `bun run icon`.
 */
import sharp from "sharp";

const PETAL = "M16 17.5C10.6 14 9.7 9.8 9.7 6.8A6.3 6.3 0 0 1 22.3 6.8C22.3 9.8 21.4 14 16 17.5Z";

/** Each petal lies under the next one, all the way round, as if the flower were about to turn. */
const FLOWER = [
	`<defs>`,
	`<linearGradient id="light" gradientUnits="userSpaceOnUse" x1="5" y1="5" x2="27" y2="26">`,
	`<stop stop-color="#ffe9cf"/><stop offset=".2" stop-color="#ffb184"/><stop offset=".45" stop-color="#e070ff"/>`,
	`<stop offset=".75" stop-color="#8d48f5"/><stop offset="1" stop-color="#5c30c8"/>`,
	`</linearGradient>`,
	`<mask id="under"><path d="${PETAL}" fill="#fff"/>`,
	`<path d="${PETAL}" stroke="#000" stroke-width="1.8" transform="rotate(72 16 16)"/></mask>`,
	`<mask id="petals" fill="#fff">`,
	...[0, 1, 2, 3, 4].map(
		(index) =>
			`<g transform="rotate(${index * 72 - 51} 16 16)"><path d="${PETAL}" mask="url(#under)"/></g>`,
	),
	`<circle cx="16" cy="16" r="3.6" fill="#000"/></mask>`,
	`</defs>`,
	`<rect width="32" height="32" fill="url(#light)" mask="url(#petals)"/>`,
	`<circle cx="16" cy="16" r="2.5" fill="#ffe9cf"/>`,
].join("");

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">`;

await Bun.write("public/icon.svg", `${SVG}${FLOWER}</svg>\n`);

const home = `${SVG}<rect width="32" height="32" fill="#0a0a0a"/><g transform="translate(16 16) scale(.76) translate(-16 -16)">${FLOWER}</g></svg>`;
await sharp(Buffer.from(home), { density: 72 * 6 })
	.resize(180, 180)
	.png({ palette: true, colours: 256 })
	.toFile("public/apple-touch-icon.png");
