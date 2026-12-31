import { describe, expect, it } from "vite-plus/test";

import {
	CALM,
	COATS,
	drawCat,
	drawHead,
	FACE,
	INK_COLOURS,
	type Ink,
	type Look,
	type Pixel,
	type Pose,
} from "#/domain/cats.ts";

const LETTERS: Readonly<Record<Ink, string>> = {
	white: "W",
	orange: "O",
	rust: "D",
	black: "K",
	cream: "A",
	brown: "B",
	grey: "G",
	beige: "E",
	pink: "P",
	blush: "C",
	nose: "N",
	mouth: "M",
	eye: "@",
	green: "&",
	blue: "%",
	lid: "~",
};

/** A drawing as text: a letter for each pixel, a small one in the shade. The last row is the ground. */
const print = (pixels: readonly Pixel[]): string => {
	const xs = pixels.map(({ x }) => x);
	const ys = pixels.map(({ y }) => y);
	const [left, top] = [Math.min(...xs), Math.min(...ys)];
	const rows = Array.from({ length: Math.max(...ys) - top + 1 }, () =>
		Array.from({ length: Math.max(...xs) - left + 1 }, () => " "),
	);
	for (const { x, y, ink, isDark } of pixels) {
		const letter = LETTERS[ink];
		rows[y - top]![x - left] = isDark ? letter.toLowerCase() : letter;
	}
	return [`from ${left}, ${top}`, ...rows.map((row) => row.join("").trimEnd())].join("\n");
};

const POSES: readonly (readonly [string, Pose, Partial<Look>])[] = [
	["walks", "walk", { eyes: -1 }],
	["walks on", "walk", { eyes: -1, stride: 0.3 }],
	["walks further", "walk", { eyes: -1, stride: 0.6 }],
	["sits", "sit", {}],
	["looks to its right", "sit", { eyes: 1, sway: 1 }],
	["has one ear down", "sit", { isEarDown: true, sway: -1 }],
	["lies", "lie", { sway: 0.9 }],
	["sleeps", "sleep", { eyes: "shut", isFull: true }],
	["crouches", "crouch", { eyes: -1, sway: 0.9 }],
	["leaps", "leap", { eyes: -1 }],
	["hangs", "hang", {}],
	["hangs longer", "hang", { stretch: 6, sway: 1 }],
	["shows its belly", "belly", { eyes: "shut", sway: 0.5 }],
	["kicks", "belly", { eyes: "shut", sway: -0.5 }],
	["turns away", "turned", {}],
];

describe("the drawing of a cat", () => {
	it.each(COATS)("%s looks as it was drawn", async (coat) => {
		const pictures = POSES.map(
			([what, pose, look]) => `${what}\n${print(drawCat({ ...CALM, ...look, coat, pose }))}`,
		);
		await expect(pictures.join("\n\n")).toMatchFileSnapshot(`./__snapshots__/cat-${coat}.txt`);
	});

	it.each(COATS)("%s has the same face in the text as in the room", (coat) => {
		const face = drawHead(coat);
		expect(face.length).toBeGreaterThan(100);
		expect(face).toHaveLength(new Set(face.map(({ x, y }) => `${x},${y}`)).size);
		const inRoom = new Map(
			drawCat({ ...CALM, coat, pose: "sit" }).map(({ x, y, ink }) => [`${x + 7},${y + 22}`, ink]),
		);
		for (const { x, y, ink } of face) {
			expect(inRoom.get(`${x},${y}`)).toBe(ink);
			expect(y).toBeLessThan(FACE.height);
		}
	});

	it("stands on the ground, whatever it does there", () => {
		for (const coat of COATS) {
			for (const [, pose, look] of POSES) {
				const lowest = Math.max(...drawCat({ ...CALM, ...look, coat, pose }).map(({ y }) => y));
				if (pose === "leap") {
					expect(lowest).toBeLessThan(-1);
				} else if (pose !== "hang") {
					expect(lowest).toBe(-1);
				}
			}
		}
	});

	it("CAT-06 is longer the longer it hangs", () => {
		const tall = (stretch: number) =>
			-Math.min(...drawCat({ ...CALM, coat: "ginger", pose: "hang", stretch }).map(({ y }) => y));
		expect(tall(9) - tall(0)).toBe(9);
	});

	it("shows no face from behind", () => {
		for (const coat of COATS) {
			const inks = new Set(
				drawCat({ ...CALM, coat, pose: "turned" })
					.filter(({ y }) => y > -19)
					.map(({ ink }) => ink),
			);
			for (const part of ["eye", "green", "blue", "nose", "mouth", "lid"] as const) {
				expect(inks).not.toContain(part);
			}
		}
	});

	it("has colours that can be told apart", () => {
		const all = Object.values(INK_COLOURS).map((colour) => colour.join(","));
		expect(new Set(all).size).toBe(all.length);
		for (const colour of Object.values(INK_COLOURS)) {
			expect(colour).toHaveLength(3);
			expect(colour.every((part) => part >= 0 && part <= 255)).toBe(true);
		}
	});
});
