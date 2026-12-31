/**
 * The rules of the room, one at a time and at their edges. A room is a value, so each test sets the
 * scene that it needs. What a visitor sees of them together is in `clowder.test.ts`.
 */
import { describe, expect, it, test } from "vite-plus/test";

import { CALM, COATS, drawCat, type Coat } from "#/domain/cats.ts";
import {
	act,
	BOX,
	furnish,
	isBoxed,
	LEAN,
	lookOf,
	nearest,
	rowOf,
	settle,
	standsOn,
	thingAt,
	tick,
	TICKS_PER_SECOND,
	type Ball,
	type Cat,
	type Room,
	type RoomEvent,
} from "#/domain/clowder.ts";

const TICK = 1 / TICKS_PER_SECOND;
const WIDTH = 288;
const room = furnish(WIDTH, "wide");

const catOf = (now: Room, coat: Coat): Cat => now.cats.find((cat) => cat.coat === coat)!;
/** The same room, with something else about one of the cats. */
const put = (now: Room, coat: Coat, change: Partial<Cat>): Room => ({
	...now,
	cats: now.cats.map((cat) => (cat.coat === coat ? { ...cat, ...change } : cat)),
});
const after = (now: Room, coat: Coat): Cat => catOf(tick(now), coat);
const lookIn = (now: Room, coat: Coat) => lookOf(catOf(now, coat), now);
const does = (now: Room, ...events: readonly RoomEvent[]): Room => events.reduce(act, now);
const ball: Ball = { x: 0, y: 5, rise: 0, drift: 0, left: 9 };
const hand = { x: 0, height: 0, speed: 0, still: 0 };

describe("a room that is small", () => {
	it("keeps the light in its middle when there is no space for it to move", () => {
		for (const to of [0, 1]) {
			expect(act(furnish(70, "narrow"), { type: "light", to }).light.to).toBe(35 - LEAN);
		}
	});

	it("lets it move as soon as there is", () => {
		const small = furnish(100, "narrow");
		expect(act(small, { type: "light", to: 0 }).light.to).toBe(50 - LEAN);
		expect(act(small, { type: "light", to: 1 }).light.to).toBeCloseTo(100 - 92 * 0.62);
	});
});

test("the slow ones have been there for a while when a visitor comes in", () => {
	expect(room.cats.map(({ since }) => since)).toStrictEqual([6, 0, 0, 0, 6]);
	expect(room.cats.map(({ looksRight }) => looksRight)).toStrictEqual([
		true,
		false,
		false,
		true,
		false,
	]);
});

describe("CAT-05 a hand", () => {
	/** Whether a hand strokes a cat at this place, seen from its paws. */
	const pleases = (across: number, up: number, y = 0) => {
		const now = put(room, "ginger", { x: 40, y });
		const height = up - rowOf("ginger") + y;
		const start = act(now, { type: "hand", x: 40 + across - 1, height: 200 });
		return catOf(act(start, { type: "hand", x: 40 + across, height }), "ginger").joy > 0;
	};

	it.each([
		[0, 10, true],
		[12.9, 10, true],
		[-12.9, 10, true],
		[13, 10, false],
		[0, 23.9, true],
		[0, 24, false],
		[0, -1.5, true],
		[0, -2, false],
	])("strokes %f to the side and %f above the paws: %s", (across, up, isStroked) => {
		expect(pleases(across, up)).toBe(isStroked);
		expect(pleases(across, up, 30)).toBe(isStroked);
	});

	it.each(["held", "leap"] as const)("does not stroke a cat that is busy: %s", (mood) => {
		const now = put(room, "siamese", { mood });
		expect(act(now, { type: "stroke", coat: "siamese" }).cats).toStrictEqual(now.cats);
	});

	it("does not stroke while it carries something", () => {
		const { x } = catOf(room, "siamese");
		const carries = does(
			room,
			{ type: "grab", thing: "box" },
			{ type: "hand", x: x - 2, height: 18 },
			{ type: "hand", x: x + 2, height: 18 },
		);
		expect(carries.cats).toStrictEqual(room.cats);
	});

	it("may go on until the patience of the calico is used up, and not further", () => {
		const patience = 90;
		const touch = (strokes: number) =>
			catOf(act(put(room, "calico", { strokes }), { type: "stroke", coat: "calico" }), "calico");
		expect(touch(patience - 30)).toMatchObject({ strokes: patience, sulks: 0 });
		expect(touch(patience - 29)).toMatchObject({ strokes: 0, sulks: 6 });
	});

	it("starts again once a cat has forgotten about it", () => {
		expect(after(put(room, "tuxedo", { strokes: 20, joy: 0.5 }), "tuxedo").strokes).toBe(20);
		expect(after(put(room, "tuxedo", { strokes: 20, joy: 0 }), "tuxedo").strokes).toBe(0);
	});

	it("finds the closest cat that wants company", () => {
		expect(nearest(put(room, "ginger", { sulks: 1 }).cats, 0)).toBe("tuxedo");
		expect(
			nearest(
				room.cats.map((cat) => ({ ...cat, sulks: 1 })),
				0,
			),
		).toBeUndefined();
	});
});

describe("CAT-06 what a hand holds", () => {
	it("moves to the side as fast as the hand, which makes it swing", () => {
		const held = does(room, { type: "hand", x: 90, height: 40 }, { type: "grab", thing: "ginger" });
		const still = tick(held);
		for (const [way, sway] of [
			[5, 1],
			[-5, -1],
			[0.5, 0.5],
		] as const) {
			const moved = tick(act(still, { type: "hand", x: 90 + way, height: 40 }));
			expect(catOf(moved, "ginger").drift).toBe(way);
			expect(lookIn(moved, "ginger").sway).toBe(sway);
		}
	});

	it("is let go where the hand is", () => {
		const held = does(room, { type: "hand", x: 90, height: 40 }, { type: "grab", thing: "box" });
		expect(act(held, { type: "drop" }).hand).toMatchObject({
			x: 90,
			height: 40,
			speed: 0,
			holds: undefined,
		});
		expect(act(room, { type: "drop" }).hand).toBeUndefined();
	});

	it("lies still once it is on the ground", () => {
		const landing: Room = { ...room, box: { ...room.box, y: 1, rise: -30 } };
		expect(tick(landing).box).toMatchObject({ y: 0, rise: 0 });
	});
});

describe("CAT-07 a hunter", () => {
	const { x } = catOf(room, "siamese");
	const waits = put(room, "siamese", { since: 1 });
	const moodOf = (now: Room) => after(now, "siamese").mood;

	it.each([
		["a ball next to it", { x: x + 30, y: 11.9 }, "stalk"],
		["a ball in the air", { x: x + 30, y: 12 }, "rest"],
		["a ball a little closer than it can see", { x: x - 59.9 }, "stalk"],
		["a ball further than it can see", { x: x - 60 }, "rest"],
	] as const)("sees %s", (_what, place, mood) => {
		expect(moodOf({ ...waits, ball: { ...ball, ...place } })).toBe(mood);
	});

	it("sees a quick hand on the floor, unless it holds something", () => {
		const quick = { ...hand, x: x + 30, height: 17.9, speed: 200 };
		expect(moodOf({ ...waits, hand: quick })).toBe("stalk");
		expect(moodOf({ ...waits, hand: { ...quick, height: 18 } })).toBe("rest");
		expect(moodOf({ ...waits, hand: { ...quick, height: -18 } })).toBe("rest");
		expect(moodOf({ ...waits, hand: { ...quick, holds: "box" } })).toBe("rest");
		expect(moodOf({ ...waits, hand: { ...quick, speed: 100 } })).toBe("rest");
	});

	it("catches its breath first, and is not tempted in its box", () => {
		const near: Room = { ...waits, ball: { ...ball, x: x + 30 } };
		expect(moodOf(put(near, "siamese", { since: 0.5 }))).toBe("rest");
		expect(moodOf({ ...near, box: { ...room.box, x, cat: "siamese" } })).toBe("rest");
	});

	it("looks where it is going to leap, for a moment", () => {
		for (const [way, looksRight] of [
			[30, true],
			[-30, false],
		] as const) {
			const near: Room = { ...waits, ball: { ...ball, x: x + way } };
			const stalks = put(near, "siamese", { mood: "stalk", looksRight: !looksRight, since: 0.55 });
			expect(after(stalks, "siamese")).toMatchObject({ mood: "stalk", looksRight });
			expect(moodOf(put(stalks, "siamese", { since: 0.56 }))).toBe("leap");
		}
	});

	it("wiggles before it leaps", () => {
		const stalks = put(room, "siamese", { mood: "stalk", since: 0.1 });
		expect(lookIn(stalks, "siamese").sway).toBeCloseTo(Math.sin(3.4));
	});

	it("does not leap out of the room", () => {
		const leap = { mood: "leap", since: 0.2, y: 10, rise: 0 } as const;
		const right = put(room, "siamese", { ...leap, x: WIDTH - 11, drift: 80 });
		expect(after(right, "siamese").x).toBe(WIDTH - 10);
		expect(after(put(room, "siamese", { ...leap, x: 11, drift: -80 }), "siamese").x).toBe(10);
	});
});

describe("where a cat goes", () => {
	it("CAT-05 is beside the light when it has had enough, and never outside the room", () => {
		const sulks = put(room, "calico", { sulks: 99 });
		const { light } = room;
		const beside = light.x + LEAN + light.wide * 0.62;
		expect(Math.abs(catOf(settle(sulks), "calico").x - beside)).toBeLessThan(1);
		const far = settle(act(sulks, { type: "light", to: 1 }));
		expect(Math.abs(catOf(far, "calico").x - (WIDTH - 12))).toBeLessThan(1);
	});

	it("CAT-09 is its box, step by step", () => {
		let now: Room = { ...room, box: { ...room.box, x: 60, cat: "ginger" } };
		for (let count = 0; count < 9 * TICKS_PER_SECOND; count += 1) {
			const { x: before, mood } = catOf(now, "ginger");
			const hasCome = mood === "rest" && Math.abs(before - 60) < 1;
			expect(isBoxed(catOf(now, "ginger"), now)).toBe(hasCome);
			now = tick(now);
			expect(Math.abs(catOf(now, "ginger").x - before)).toBeLessThan(1);
		}
		expect(catOf(now, "ginger").x).toBe(60);
		// Now the two go together, even when the box is carried away with a jerk.
		const carried = tick(
			does(now, { type: "grab", thing: "box" }, { type: "hand", x: 200, height: 0 }),
		);
		expect(catOf(carried, "ginger").x).toBe(200);
		expect(isBoxed(catOf(carried, "ginger"), carried)).toBe(true);
	});

	it("is reached when it is less than a pixel away", () => {
		const now: Room = { ...room, box: { ...room.box, x: 60, cat: "ginger" } };
		expect(after(put(now, "ginger", { mood: "go", x: 59 }), "ginger").mood).toBe("go");
		expect(after(put(now, "ginger", { mood: "go", x: 59.1 }), "ginger").mood).toBe("rest");
	});

	it("CAT-03 is not where it goes before it has noticed", () => {
		const notices = act(put(room, "ginger", { mood: "notice", since: 0.9 }), {
			type: "light",
			to: 0,
		});
		expect(after(notices, "ginger").mood).toBe("notice");
		expect(after(put(notices, "ginger", { since: 0.91 }), "ginger").mood).toBe("go");
	});

	it("makes it turn to the middle once, unless it sulks", () => {
		// The siamese looks to the left when it has just sat down.
		const { x } = catOf(room, "siamese");
		const turned = (change: Partial<Cat>) =>
			after(put(room, "siamese", { x, looksRight: true, ...change }), "siamese").looksRight;
		expect(turned({ mood: "go" })).toBe(false);
		expect(turned({ mood: "rest", since: 5 })).toBe(true);
		const beside = room.light.x + LEAN + room.light.wide * 0.62;
		expect(turned({ mood: "go", x: beside, sulks: 5 })).toBe(true);
	});
});

describe("CAT-08 the ball", () => {
	const alone: Room = { ...room, cats: [] };
	const next = (now: Room, change: Partial<Ball>) => tick({ ...now, ball: { ...ball, ...change } });

	it("jumps to the middle of the room", () => {
		const driftAt = (x: number) => act(room, { type: "ball", x }).ball?.drift;
		expect([driftAt(100), driftAt(WIDTH / 2), driftAt(200)]).toStrictEqual([14, -14, -14]);
	});

	it("is gone when its time is up", () => {
		expect(next(alone, { left: TICK }).ball).toBeUndefined();
		expect(next(alone, { left: TICK * 1.5 }).ball).toBeDefined();
	});

	it("turns around at a wall", () => {
		expect(next(alone, { x: 3.2, drift: -14 }).ball).toMatchObject({ x: 3, drift: 14 });
		expect(next(alone, { x: WIDTH - 3.2, drift: 14 }).ball).toMatchObject({
			x: WIDTH - 3,
			drift: -14,
		});
		expect(next(alone, { x: 100, drift: 14 }).ball?.drift).toBe(14);
	});

	it("bounces when it comes down fast", () => {
		expect(next(alone, { y: 1, rise: -100 }).ball).toMatchObject({
			y: 0,
			rise: 55.000000000000007,
		});
		expect(next(alone, { y: 1, rise: -40 }).ball).toMatchObject({ y: 0, rise: 0 });
	});

	describe("is slapped by a cat that lands", () => {
		const slap = (x: number, across: number, y = 5.9) => {
			const lands = put(room, "siamese", { x, y: 0, mood: "leap", since: 0.5 });
			const { rise, drift } = next(lands, { x: x + across, y }).ball!;
			return rise === 70 ? drift : undefined;
		};

		it.each([
			["on its right, to the right", 150, 5, 55],
			["on its left, to the left", 150, -5, -55],
			["just within its reach", 150, 15.9, 55],
			["out of its reach", 150, 16, undefined],
			["near the left wall, away from that", 45, -5.1, 55],
			["a little further from it", 45, -5, -55],
			["near the right wall, away from that", 240, 8.1, -55],
			["a little further from that", 240, 8, 55],
		])("%s", (_where, x, across, drift) => {
			expect(slap(x, across)).toBe(drift);
		});

		it("but not when it flies over the paws", () => {
			expect(slap(150, 5, 6)).toBeUndefined();
		});
	});
});

test("CAT-04 the light goes on to the same places in the same order", () => {
	const places: number[] = [];
	let now = room;
	while (places.length < 4) {
		const { part } = now.light;
		now = tick(now);
		if (now.light.part !== part) {
			places.push(now.light.part);
		}
	}
	expect(places).toStrictEqual([0.72, 0.5, 0.3, 0.72]);
});

describe("CAT-17 a room in which no movement is to be seen", () => {
	it("is ready at once when nobody has anywhere to go", () => {
		expect(settle(room).time).toBeCloseTo(TICK);
		const held = does(room, { type: "grab", thing: "ginger" });
		expect(settle(held).time).toBeCloseTo(TICK);
	});

	it("is ready when everybody is where they want to be, and no longer happy", () => {
		const moved = settle(act(room, { type: "light", to: 0.2 }));
		expect(moved.cats.every(({ mood }) => mood === "rest")).toBe(true);
		expect(moved.time).toBeGreaterThan(3);
		expect(moved.time).toBeLessThan(30);
		const stroked = settle(act(room, { type: "stroke", coat: "siamese" }));
		expect(catOf(stroked, "siamese").joy).toBe(0);
		expect(stroked.time).toBeCloseTo(1.6, 0);
	});

	it("has no ball that hangs in the air", () => {
		const played = settle(act(room, { type: "ball", x: 100 }));
		expect(played.ball).toBeUndefined();
		expect(played.time).toBeGreaterThan(15);
	});
});

test("CAT-11 a hello wakes those who rest, and disturbs nobody else", () => {
	const walks = put(room, "tuxedo", { mood: "go", since: 2 });
	expect(act(walks, { type: "call" }).cats.map(({ since }) => since)).toStrictEqual([
		0, 0, 0, 2, 0,
	]);
});

describe("CAT-10 what a cat looks like", () => {
	it("each breathes and sways by a clock of its own", () => {
		expect(room.cats.map((cat) => lookOf(cat, room).isFull)).toStrictEqual([
			false,
			true,
			false,
			true,
			false,
		]);
		expect(lookIn(room, "ginger").sway).toBeCloseTo(Math.sin((20 - 0.34 * 23) * 1.6));
		const breaths = Array.from({ length: 100 }, (_, count) => {
			const now = { ...room, time: count / 10 };
			return lookIn(now, "ginger").isFull;
		});
		const turns = breaths.filter((isFull, index) => isFull !== breaths[index - 1]).length - 1;
		expect(turns).toBeGreaterThanOrEqual(5);
		expect(turns).toBeLessThanOrEqual(7);
	});

	it("looks straight at what is right in front of it", () => {
		const { x } = catOf(room, "calico");
		const eyesAt = (across: number) =>
			lookIn({ ...room, hand: { ...hand, x: x + across, height: 60 } }, "calico").eyes;
		expect([eyesAt(-14), eyesAt(-13.9), eyesAt(13.9), eyesAt(14)]).toStrictEqual([-1, 0, 0, 1]);
	});

	it("blinks slowly from the first moment to the last", () => {
		const { x } = catOf(room, "calico");
		const eyesAfter = (still: number) =>
			lookIn({ ...room, hand: { ...hand, x, height: 20, still } }, "calico").eyes;
		expect([1.4, 1.5, 2.5, 2.6].map(eyesAfter)).toStrictEqual([0, "shut", "shut", 0]);
	});

	it("the ragdoll rolls over after a good while", () => {
		const poseAfter = (strokes: number) =>
			lookIn(put(room, "ragdoll", { joy: 1, strokes }), "ragdoll").pose;
		expect([poseAfter(60), poseAfter(61)]).toStrictEqual(["lie", "belly"]);
	});

	it("falls asleep after its time, and not before", () => {
		const poseAfter = (since: number) => lookIn(put(room, "ginger", { since }), "ginger").pose;
		expect([1.6, 1.7, 4, 4.1].map(poseAfter)).toStrictEqual(["sit", "lie", "lie", "sleep"]);
	});
});

describe("what a hand gets hold of", () => {
	const { box } = room;
	const half = BOX.width / 2;

	it.each([
		[half, 0, "box"],
		[-half, 0, "box"],
		[half + 0.1, 0, undefined],
		[0, -2, "box"],
		[0, -2.1, undefined],
		[0, BOX.height, "box"],
		[0, BOX.height + 0.1, undefined],
	])("CAT-09 %f beside the middle of the box and %f above its floor: %s", (across, up, thing) => {
		const place = { x: box.x + across, height: up - BOX.row };
		expect(thingAt(room, place)).toBe(thing);
		const lifted = { ...room, box: { ...box, y: 40 } };
		expect(thingAt(lifted, { ...place, height: place.height + 40 })).toBe(thing);
		expect(thingAt(lifted, place)).toBeUndefined();
	});

	it("CAT-06 is a cat wherever it is drawn, and as far beside it as a finger is wide", () => {
		for (const coat of COATS) {
			for (const looksRight of [true, false]) {
				for (const y of [0, 40]) {
					const now = put({ ...room, cats: [catOf(room, coat)] }, coat, { x: 200, y, looksRight });
					const pixels = drawCat(lookIn(now, coat));
					// The end of the tail, which is only on one side of it.
					const tail = pixels.reduce((one, other) => (other.x > one.x ? other : one));
					const beside = (far: number) => ({
						x: 200 + (looksRight ? -1 : 1) * (tail.x + far),
						height: y - rowOf(coat) - tail.y,
					});
					expect(thingAt(now, beside(0)), coat).toBe(coat);
					expect(thingAt(now, beside(2)), coat).toBe(coat);
					expect(thingAt(now, beside(2.1)), coat).toBeUndefined();
					const top = pixels.reduce((one, other) => (other.y < one.y ? other : one));
					const above = (far: number) => ({
						x: 200 + (looksRight ? -1 : 1) * top.x,
						height: y - rowOf(coat) - top.y + far,
					});
					expect(thingAt(now, above(2)), coat).toBe(coat);
					expect(thingAt(now, above(2.1)), coat).toBeUndefined();
				}
			}
		}
	});

	it("is the one in front, where two of them are", () => {
		const { x } = catOf(room, "ginger");
		expect(thingAt(put(room, "tuxedo", { x }), { x, height: 0 })).toBe("tuxedo");
	});

	it("CAT-09 a cat in a box stands on its floor, however high that is", () => {
		const owned: Room = { ...room, box: { ...box, cat: "ginger", isTaken: true } };
		expect(standsOn(catOf(owned, "ginger"), owned)).toBe(BOX.row - 4);
		const lifted = { ...owned, box: { ...owned.box, y: 6 } };
		expect(standsOn(catOf(lifted, "ginger"), lifted)).toBe(BOX.row - 10);
		expect(standsOn(catOf(lifted, "calico"), lifted)).toBe(rowOf("calico"));
		expect(act(owned, { type: "grab", thing: "ginger" }).box).toStrictEqual({
			...box,
			cat: undefined,
			isTaken: false,
		});
		expect(lookIn(owned, "ginger")).toMatchObject({
			...CALM,
			coat: "ginger",
			isFull: false,
			sway: expect.any(Number) as number,
		});
	});
});
