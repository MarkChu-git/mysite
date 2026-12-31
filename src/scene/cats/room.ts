/**
 * The room as a picture: light from a window on the floor, the cats, their box and their ball.
 *
 * It is drawn into plain memory, so the page, the pictures for shared links and the tests all get
 * the same one.
 */
import { drawCat, INK_COLOURS, type Ink } from "#/domain/cats.ts";
import {
	BOX,
	FLOOR,
	isBoxed,
	LEAN,
	PATTERN,
	lookOf,
	rowOf,
	standsOn,
	type Ball,
	type Box,
	type Cat,
	type Room,
} from "#/domain/clowder.ts";
import { toRgb } from "#/domain/spectrum.ts";

export type Rgb = readonly [number, number, number];

export interface Picture {
	readonly width: number;
	readonly height: number;
	/** Red, green, blue and how solid it is, for each pixel from the upper left. */
	readonly data: Uint8ClampedArray<ArrayBuffer>;
}

/** The middle of the floor is this far above the lower edge of a picture. */
export const BELOW = 23;

const NIGHT: Rgb = [44, 36, 78];
const PAGE: Rgb = [8, 8, 8];
const CARD: Rgb = [196, 146, 98];
const HEART: Rgb = [255, 112, 132];

const mix = (from: Rgb, to: Rgb, part: number): Rgb => [
	from[0] + (to[0] - from[0]) * part,
	from[1] + (to[1] - from[1]) * part,
	from[2] + (to[2] - from[2]) * part,
];
const smooth = (low: number, high: number, value: number) => {
	const part = Math.min(1, Math.max(0, (value - low) / (high - low)));
	return part * part * (3 - 2 * part);
};

/** The colour of the light from a lamp of one wavelength, soft enough to lie on fur. */
export const lampOf = (nm: number): Rgb => {
	const [red, green, blue] = toRgb(nm);
	return mix([red * 255, green * 255, blue * 255], [255, 255, 255], 0.4);
};

/** Bayer's pattern makes many shades out of two. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const threshold = (x: number, y: number) =>
	((BAYER[(y % PATTERN) * PATTERN + (x % PATTERN)] ?? 0) + 0.5) / 16;

/** How much light comes through the panes of the window to a place on the floor. */
const pane = (x: number, z: number, wide: number): number => {
	const [across, down] = [(x - (z * LEAN) / 18) / wide + 0.5, z / FLOOR.deep];
	if (across < 0 || across > 1 || down < 0 || down > 1) {
		return 0;
	}
	const isBar =
		(across > 0.1 && ((across * 3) % 1) * wide < 4.8) || Math.abs(down - 0.5) * FLOOR.deep < 0.8;
	return isBar ? 0 : 0.6 + 0.4 * down;
};

const HEART_SHAPE = ["XX.XX", "XXXXX", ".XXX.", "..X.."];
const NOTE_SHAPE = ["..XX", "..X.", "..X.", "XXX.", "XXX."];
const SLEEP_SHAPES = [
	["XXXX", "..X.", ".X..", "XXXX"],
	["XXX", ".X.", "XXX"],
];

/**
 * Draws the room. `floor` is the row of the middle of its floor, and `light` the colour of the
 * light. What is not drawn stays clear.
 */
export const paintRoom = (
	{ width, height, data }: Picture,
	room: Room,
	{ floor, light }: { readonly floor: number; readonly light: Rgb },
): void => {
	data.fill(0);
	const put = (left: number, top: number, colour: Rgb, solid = 1) => {
		const [x, y] = [Math.round(left), Math.round(top)];
		if (x >= 0 && x < width && y >= 0 && y < height) {
			const index = (y * width + x) * 4;
			data[index] = colour[0];
			data[index + 1] = colour[1];
			data[index + 2] = colour[2];
			data[index + 3] = solid * 255;
		}
	};
	const shape = (
		rows: readonly string[],
		left: number,
		top: number,
		colour: Rgb,
		solid: number,
	) => {
		for (const [y, row] of rows.entries()) {
			for (let x = 0; x < row.length; x += 1) {
				if (row.charAt(x) === "X") {
					put(left + x, top + y, colour, solid);
				}
			}
		}
	};

	const at = room.light.x;
	const { wide } = room.light;
	const [bright, dim, faint] = [
		mix(PAGE, light, 0.9),
		mix(PAGE, light, 0.42),
		mix(PAGE, light, 0.17),
	];
	const top = floor - FLOOR.above;
	for (let y = Math.max(0, top - 6); y < height; y += 1) {
		for (let x = 0; x < width; x += 1) {
			const z = y - top;
			const lit = pane(x - at, z, wide);
			const step = threshold(x, z + PATTERN * 2);
			if (lit > 0) {
				put(x, y, lit * 0.86 > step ? bright : dim);
			} else {
				// What the floor throws back.
				const far = Math.hypot((x - at - LEAN) / (wide * 0.86), (z - FLOOR.deep / 2) / 26);
				if ((1 - smooth(0.4, 1.25, far)) * 0.42 > step) {
					put(x, y, faint);
				}
			}
		}
	}

	/** How much of the light falls on something that stands at `x`. */
	const litAt = (x: number) => smooth(wide * 0.76, wide * 0.46, Math.abs(x - at - LEAN * 0.6));
	const shaded = (base: Rgb, lit: number, isDark: boolean): Rgb => {
		const tinted: Rgb = [
			(base[0] * light[0]) / 255,
			(base[1] * light[1]) / 255,
			(base[2] * light[2]) / 255,
		];
		const day = mix(mix(base, tinted, 0.28), NIGHT, isDark ? 0.32 : 0);
		return mix(mix(NIGHT, base, isDark ? 0.2 : 0.42), day, lit);
	};
	const shadow = (x: number, y: number, half: number) => {
		for (let row = 0; row <= 2; row += 1) {
			for (let across = row * 3 - half; across <= half - row * 3; across += 1) {
				put(x + across, y + row, mix(PAGE, light, 0.1));
			}
		}
	};

	const drawBox = ({ x, y }: Box, isFront: boolean) => {
		const ground = floor + BOX.row - Math.round(y);
		const left = Math.round(x) - (BOX.width - 1) / 2;
		const right = left + BOX.width - 1;
		const lit = litAt(x);
		if (!isFront) {
			shadow(Math.round(x), floor + BOX.row, 17);
			for (let row = 1; row <= 4; row += 1) {
				for (let column = left + 1; column < right; column += 1) {
					put(column, ground - BOX.height - row + 2, shaded(mix(CARD, NIGHT, 0.45), lit, true));
				}
			}
			return;
		}
		for (let row = 0; row < BOX.height; row += 1) {
			for (let column = left; column <= right; column += 1) {
				const isTape = Math.abs(column - Math.round(x)) < 2 && row > 6;
				const isEdge = row === 0 || column === right;
				put(
					column,
					ground - row,
					shaded(isTape ? mix(CARD, [255, 240, 214], 0.5) : CARD, lit, isEdge),
				);
			}
		}
		// Two flaps that stand open.
		for (let step = 0; step < 6; step += 1) {
			for (const row of [0, 1]) {
				const y0 = ground - BOX.height + 1 + Math.floor(step / 2) + row;
				put(left - 1 - step, y0, shaded(CARD, lit, row === 1));
				put(right + 1 + step, y0, shaded(CARD, lit, row === 1));
			}
		}
	};

	const drawOne = (cat: Cat) => {
		const boxed = isBoxed(cat, room);
		const look = lookOf(cat, room);
		const x = Math.round(cat.x);
		const ground = floor + Math.round(standsOn(cat, room));
		const y = ground - Math.round(cat.y);
		const turned = cat.looksRight ? -1 : 1;
		if (!boxed) {
			const isUpright = ["sit", "hang", "turned"].includes(look.pose);
			shadow(x, ground, Math.max(4, (isUpright ? 9 : 15) - Math.round(cat.y / 6)));
		}
		// Whoever is close to the visitor is never in the dark.
		const lit =
			cat.mood === "held" || cat.mood === "fall" ? Math.max(0.85, litAt(cat.x)) : litAt(cat.x);
		const colours = new Map<string, Rgb>();
		const colourOf = (ink: Ink, isDark: boolean) => {
			const key = `${ink}${isDark}`;
			const known = colours.get(key) ?? shaded(INK_COLOURS[ink], lit, isDark);
			colours.set(key, known);
			return known;
		};
		for (const pixel of drawCat(look)) {
			put(x + pixel.x * turned, y + pixel.y, colourOf(pixel.ink, pixel.isDark));
		}
		const head = x - (look.pose === "sit" ? 0 : 10) * turned;
		if (look.pose === "sleep") {
			for (const [index, rows] of SLEEP_SHAPES.entries()) {
				const part = (room.time * 0.26 + index * 0.5 + (rowOf(cat.coat) + 9) / 40) % 1;
				const solid = Math.sin(Math.PI * part);
				if (solid > 0.25) {
					shape(rows, head - 8 * turned, y - 15 - part * 9, INK_COLOURS.white, solid * 0.75);
				}
			}
		}
		if (room.greets > 0 && cat.coat === "siamese") {
			// Siamese cats talk.
			for (const later of [0, 0.5]) {
				const part = (room.greets * 0.9 + later) % 1;
				shape(NOTE_SHAPE, head + 9 + later * 8, y - 34 + part * 10, INK_COLOURS.white, part);
			}
		}
		if (cat.joy > 0) {
			const part = (room.time * 1.1) % 1;
			shape(HEART_SHAPE, head - 2, y - 26 - part * 7, HEART, Math.min(1, (1 - part) * 2.5));
		}
	};

	const drawBall = ({ x, y }: Ball) => {
		shadow(Math.round(x), floor + 5, 4);
		for (let across = -2; across <= 2; across += 1) {
			for (let up = 0; up <= 4; up += 1) {
				if (Math.abs(across) + Math.abs(up - 2) < 4) {
					const isUnder = up === 0 || across === 2;
					put(
						x + across,
						floor + 5 - y - up,
						isUnder ? mix(light, NIGHT, 0.45) : mix(light, [255, 255, 255], 0.75),
					);
				}
			}
		}
	};

	const inBox = room.cats.find((cat) => isBoxed(cat, room));
	const layers: readonly { readonly row: number; readonly draw: () => void }[] = [
		...room.cats
			.filter((cat) => cat !== inBox)
			.map((cat) => ({
				// Whoever is held is closest to the visitor.
				row: cat.mood === "held" ? 99 : rowOf(cat.coat),
				draw: () => {
					drawOne(cat);
				},
			})),
		{
			row: BOX.row,
			draw: () => {
				drawBox(room.box, false);
				if (inBox) {
					drawOne(inBox);
				}
				drawBox(room.box, true);
			},
		},
	];
	for (const { draw } of layers.toSorted((one, other) => one.row - other.row)) {
		draw();
	}
	if (room.ball) {
		drawBall(room.ball);
	}
};

export const emptyPicture = (width: number, height: number): Picture => ({
	width,
	height,
	data: new Uint8ClampedArray(width * height * 4),
});
