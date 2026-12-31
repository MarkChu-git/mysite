import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { expect } from "vite-plus/test";

import { COATS, drawCat } from "#/domain/cats.ts";
import {
	act,
	furnish,
	isBoxed,
	isLit,
	lookOf,
	rowOf,
	tick,
	TICKS_PER_SECOND,
	type Room,
	type RoomEvent,
} from "#/domain/clowder.ts";

const widths = gen.int({ min: 107, max: 480 });
/** What a visitor does, and for how many ticks they then wait. */
const deeds = gen.array(
	gen.tuple(
		gen.int({ min: 0, max: 8 }),
		gen.int({ min: -30, max: 510 }),
		gen.int({ min: 0, max: 45 }),
	),
	{ minLength: 1, maxLength: 24 },
);

const eventOf = (kind: number, x: number): RoomEvent => {
	const coat = COATS[Math.abs(x) % COATS.length]!;
	const events: readonly RoomEvent[] = [
		{ type: "light", to: x / 480 },
		{ type: "hand", x, height: (x * 7) % 90 },
		{ type: "hand", x: x + 9, height: -10 },
		{ type: "grab", thing: coat },
		{ type: "grab", thing: "box" },
		{ type: "drop" },
		{ type: "stroke", coat },
		{ type: "ball", x: Math.max(3, x % 100) },
		{ type: "call" },
	];
	return events[kind]!;
};

/**
 * How far a cat gets in one tick: a leap goes 46 pixels in 0.55 seconds and nothing is quicker.
 * `formal/box.tla.ts` checks the rules of the box. This checks that the whole room follows them.
 */
const STEP = 46 / 0.55 / TICKS_PER_SECOND + 0.001;

/** What has to be true at every moment. */
const check = (room: Room, before: Room) => {
	for (const [index, { coat, x, mood }] of room.cats.entries()) {
		const isCarried = mood === "held" || (isBoxed(room.cats[index]!, before) && room.box.x === x);
		expect(isCarried || Math.abs(x - before.cats[index]!.x) <= STEP, `${coat} jumps`).toBe(true);
	}
	for (const cat of room.cats) {
		expect(cat.y).toBeGreaterThanOrEqual(0);
		if (cat.y > 0) {
			expect(["held", "fall", "leap"]).toContain(cat.mood);
		}
		expect(cat.mood === "held").toBe(room.hand?.holds === cat.coat);
		expect(cat.stride).toBeGreaterThanOrEqual(0);
		expect(cat.stride).toBeLessThan(1);
	}
	expect(room.cats.filter((cat) => isBoxed(cat, room)).length).toBeLessThanOrEqual(1);
};

const isHome = (room: Room) =>
	room.ball === undefined &&
	room.cats.every(
		(cat) =>
			cat.mood === "rest" &&
			cat.sulks === 0 &&
			(isBoxed(cat, room) || isLit(room, { x: cat.x, height: -rowOf(cat.coat) })),
	);

propTest(
	"CAT-03 whatever a visitor does, every cat ends up in the light or in the box",
	property(widths, deeds, (width, all) => {
		let room = furnish(width, width < 190 ? "narrow" : "wide");
		for (const [kind, x, pause] of all) {
			room = act(room, eventOf(kind, x));
			for (let count = 0; count <= pause; count += 1) {
				const before = room;
				room = tick(before);
				check(room, before);
			}
			for (const cat of room.cats) {
				expect(drawCat(lookOf(cat, room)).length).toBeGreaterThan(150);
			}
		}
		// The visitor leaves. The light stays where it is, and the slowest cat has a long way.
		room = act(room, { type: "away" });
		for (let count = 0; count < 70 * TICKS_PER_SECOND && !isHome(room); count += 1) {
			room = { ...tick(room), idle: 0 };
		}
		expect(isHome(room), JSON.stringify(room)).toBe(true);
	}),
);
