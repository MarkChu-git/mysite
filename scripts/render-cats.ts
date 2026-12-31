/**
 * Draws the cats where nothing can move: the room before its script has come, and the icon.
 *
 * Run it after a change to the cats or to their room: `bun run cats`.
 */
import { mkdirSync } from "node:fs";

import sharp from "sharp";

import { FIRST_PICK } from "../src/client/pick.ts";
import { drawHead, FACE, INK_COLOURS } from "../src/domain/cats.ts";
import { furnish, LEAN } from "../src/domain/clowder.ts";
import { BELOW, emptyPicture, lampOf, paintRoom } from "../src/scene/cats/room.ts";

const HEIGHT = 80;
/** A room that is wide enough for all of the light, and how much of it the picture shows. */
const ROOM = 480;
const ACROSS = { narrow: 240, wide: 288 } as const;

mkdirSync("public/cats", { recursive: true });
for (const start of ["narrow", "wide"] as const) {
	const across = ACROSS[start];
	const room = furnish(ROOM, start);
	const picture = emptyPicture(ROOM, HEIGHT);
	paintRoom(picture, room, { floor: HEIGHT - BELOW, light: lampOf(FIRST_PICK) });
	await sharp(Buffer.from(picture.data.buffer), {
		raw: { width: ROOM, height: HEIGHT, channels: 4 },
	})
		.extract({
			left: room.light.x + LEAN - across / 2,
			top: 0,
			width: across,
			height: HEIGHT,
		})
		.png({ palette: true, compressionLevel: 9 })
		.toFile(`public/cats/${start}.png`);
}

const SIDE = 16;
const head = drawHead("ginger")
	.map(({ x, y, ink, isDark }) => {
		const [red, green, blue] = INK_COLOURS[ink].map((part) =>
			Math.round(part * (isDark ? 0.8 : 1)),
		);
		return `<path fill="rgb(${red} ${green} ${blue})" d="M${x} ${y}h1v1h-1z"/>`;
	})
	.join("");
const icon = (ground: string, scale: number) =>
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIDE} ${SIDE}" shape-rendering="crispEdges">${ground}<g transform="translate(${SIDE / 2} ${SIDE / 2}) scale(${scale}) translate(${-(FACE.width + 1) / 2} ${-FACE.height / 2})">${head}</g></svg>`;

await Bun.write("public/icon.svg", `${icon("", 1)}\n`);
// Eight pixels of the screen for each one of the cat, and the light behind it.
const [red, green, blue] = lampOf(FIRST_PICK).map((part) => Math.round(part * 0.34));
const home = icon(
	`<rect width="16" height="16" fill="#0b0a0a"/><path d="M0 10.4H16V16H0z" fill="rgb(${red} ${green} ${blue})"/>`,
	0.75,
);
await sharp(Buffer.from(home), { density: 72 * 12 })
	.resize(192, 192, { kernel: "nearest" })
	.resize(180, 180)
	.png({ palette: true })
	.toFile("public/apple-touch-icon.png");
