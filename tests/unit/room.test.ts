import { describe, expect, it } from "vite-plus/test";

import { act, BOX, furnish, tick, type Room } from "#/domain/clowder.ts";
import {
	BELOW,
	emptyPicture,
	lampOf,
	paintRoom,
	type Picture,
	type Rgb,
} from "#/scene/cats/room.ts";

const SIZE = { width: 288, height: 100 } as const;
const FLOOR = SIZE.height - BELOW;
const GOLD = lampOf(586);

const paint = (room: Room, light: Rgb = GOLD): Picture => {
	const picture = emptyPicture(SIZE.width, SIZE.height);
	paintRoom(picture, room, { floor: FLOOR, light });
	return picture;
};
/** The colour of a pixel, and how solid it is. */
const at = ({ width, data }: Picture, x: number, y: number) => {
	const start = (Math.round(y) * width + Math.round(x)) * 4;
	return [...data.subarray(start, start + 4)] as [number, number, number, number];
};
const brightness = ([red, green, blue]: readonly number[]) =>
	(red ?? 0) + (green ?? 0) + (blue ?? 0);
const room = furnish(SIZE.width, "wide");

describe("the picture of the room", () => {
	it("is bright in the light, and clear away from it", () => {
		const picture = paint(room);
		const { x } = room.light;
		expect(brightness(at(picture, x + 8, FLOOR - 7))).toBeGreaterThan(200);
		expect(at(picture, 4, FLOOR)).toStrictEqual([0, 0, 0, 0]);
		expect(at(picture, x, 4)).toStrictEqual([0, 0, 0, 0]);
	});

	it("CAT-15 takes the colour of the light", () => {
		const { x } = room.light;
		const sumOf = (light: Rgb) => {
			const picture = paint(room, light);
			const sum = [0, 0, 0];
			for (let column = x - 40; column < x + 40; column += 1) {
				for (const [part, value] of at(picture, column, FLOOR - 4)
					.slice(0, 3)
					.entries()) {
					sum[part]! += value;
				}
			}
			return sum as [number, number, number];
		};
		const [red, , blue] = sumOf(lampOf(650));
		expect(red).toBeGreaterThan(blue * 1.4);
		const [coldRed, , coldBlue] = sumOf(lampOf(465));
		expect(coldBlue).toBeGreaterThan(coldRed * 1.4);
	});

	it("CAT-06 shows a cat in the hand in good light, even far from the window", () => {
		const { x } = room.cats[0]!;
		let held = act(act(room, { type: "hand", x, height: 20 }), { type: "grab", thing: "ginger" });
		held = tick(act(held, { type: "hand", x: 30, height: 60 }));
		const cat = held.cats[0]!;
		const [red, , blue] = at(paint(held), cat.x - 5, FLOOR - 9 - cat.y - 22);
		expect(red).toBeGreaterThan(180);
		expect(red).toBeGreaterThan(blue + 60);
	});

	it("draws nothing outside", () => {
		const away = {
			...room,
			cats: room.cats.map((cat, index) => ({ ...cat, x: index % 2 === 0 ? -4 : SIZE.width + 3 })),
			box: { ...room.box, x: SIZE.width },
			ball: { x: 1, y: 90, rise: 0, drift: 0, left: 1 },
		};
		const small = emptyPicture(SIZE.width, 40);
		paintRoom(small, away, { floor: 40 - BELOW, light: GOLD });
		expect(small.data).toHaveLength(SIZE.width * 40 * 4);
		// What leaves on one side does not come in on the other.
		expect(at(small, 30, 2)).toStrictEqual([0, 0, 0, 0]);
	});

	it("starts afresh each time", () => {
		const picture = paint(act(room, { type: "ball", x: 30 }));
		paintRoom(picture, room, { floor: FLOOR, light: GOLD });
		expect(picture.data).toStrictEqual(paint(room).data);
	});

	it("CAT-09 draws who is in the box behind its front", () => {
		const boxed = {
			...room,
			box: { ...room.box, cat: "ginger" as const, isTaken: true },
			cats: room.cats.map((cat) => ({ ...cat, x: cat.coat === "ginger" ? room.box.x : cat.x })),
		};
		const [empty, full] = [paint(room), paint(boxed)];
		const front = FLOOR + BOX.row - 3;
		expect(at(full, room.box.x + 5, front)).toStrictEqual(at(empty, room.box.x + 5, front));
		expect(brightness(at(full, room.box.x + 5, front - 18))).toBeGreaterThan(
			brightness(at(empty, room.box.x + 5, front - 18)) + 100,
		);
	});
});
