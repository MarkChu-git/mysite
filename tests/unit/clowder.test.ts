import { describe, expect, it, test } from "vite-plus/test";

import { COATS, type Coat } from "#/domain/cats.ts";
import {
	act,
	BOX,
	FLOOR,
	furnish,
	isBoxed,
	isLit,
	LEAN,
	lookOf,
	nearest,
	rowOf,
	settle,
	START,
	thingAt,
	tick,
	TICKS_PER_SECOND,
	type Cat,
	type Room,
	type RoomEvent,
} from "#/domain/clowder.ts";

const WIDTH = 288;
const wait = (room: Room, seconds: number): Room => {
	let now = room;
	for (let count = 0; count < seconds * TICKS_PER_SECOND; count += 1) {
		now = tick(now);
	}
	return now;
};
const does = (room: Room, ...events: readonly RoomEvent[]): Room => events.reduce(act, room);
const catOf = (room: Room, coat: Coat): Cat => room.cats.find((cat) => cat.coat === coat)!;
const poseOf = (room: Room, coat: Coat) => lookOf(catOf(room, coat), room).pose;
const moodsOf = ({ cats }: Room) => Object.fromEntries(cats.map(({ coat, mood }) => [coat, mood]));
/** A hand goes back and forth over a cat. */
const stroke = (room: Room, coat: Coat, times: number, wide = 4): Room => {
	let now = room;
	for (let count = 0; count < times; count += 1) {
		const { x } = catOf(now, coat);
		const height = 10 - rowOf(coat);
		now = tick(act(now, { type: "hand", x: x + (count % 2 === 0 ? wide : -wide) / 2, height }));
	}
	return now;
};

const round = (value: number) => value.toFixed(1);
const describeCats = (now: Room): readonly string[] =>
	now.cats.map((cat) => {
		const { pose, eyes } = lookOf(cat, now);
		const side = cat.looksRight ? "right" : "left";
		return `${cat.coat} ${pose} ${round(cat.x)},${round(cat.y)} ${side} ${eyes} ${round(cat.stride)}`;
	});

const room = furnish(WIDTH, "wide");

describe("the room", () => {
	it("CAT-01 has five cats in the light, and a box beside it", () => {
		expect(room.cats.map(({ coat }) => coat)).toStrictEqual([...COATS]);
		for (const { coat, x, mood } of room.cats) {
			expect(isLit(room, { x, height: -rowOf(coat) }), coat).toBe(true);
			expect(mood).toBe("rest");
		}
		expect(isLit(room, { x: room.box.x, height: -BOX.row })).toBe(false);
	});

	it.each([107, 120, 130, 144, 253])("CAT-01 fits a phone %i pixels wide", (width) => {
		const small = furnish(width, "narrow");
		for (const { coat, x } of small.cats) {
			expect(x, coat).toBeGreaterThan(8);
			expect(x, coat).toBeLessThan(width - 6);
		}
		expect(small.box.x).toBeGreaterThanOrEqual(BOX.width / 2);
		expect(small.light.wide).toBe(START.narrow.wide);
	});

	it("knows what is in the light, which leans", () => {
		const { x, wide } = room.light;
		expect(isLit(room, { x: x - wide / 2, height: FLOOR.above })).toBe(true);
		expect(isLit(room, { x: x - wide / 2 - 1, height: FLOOR.above })).toBe(false);
		expect(isLit(room, { x: x + wide / 2, height: FLOOR.above })).toBe(true);
		const front = FLOOR.above - FLOOR.deep;
		expect(isLit(room, { x: x - wide / 2, height: front })).toBe(false);
		expect(isLit(room, { x: x + LEAN * 2 + wide / 2 - 0.1, height: front })).toBe(true);
		expect(isLit(room, { x, height: FLOOR.above + 1 })).toBe(false);
		expect(isLit(room, { x: x + LEAN * 2, height: front - 1 })).toBe(false);
	});
});

describe("CAT-03 the light", () => {
	it("is followed by all, each in its own time", () => {
		let now = does(room, { type: "light", to: 0.2 });
		const left = new Map<Coat, number>();
		const arrived = new Map<Coat, number>();
		for (let count = 0; count < 20 * TICKS_PER_SECOND; count += 1) {
			now = { ...tick(now), idle: 0 };
			for (const { coat, mood } of now.cats) {
				if (mood === "go" && !left.has(coat)) {
					left.set(coat, now.time);
				}
				if (mood === "rest" && left.has(coat) && !arrived.has(coat)) {
					arrived.set(coat, now.time);
				}
			}
		}
		const order = (times: ReadonlyMap<Coat, number>) =>
			[...times].toSorted(([, one], [, other]) => one - other).map(([coat]) => coat);
		expect(order(left)).toStrictEqual(["tuxedo", "siamese", "ginger", "ragdoll", "calico"]);
		expect(order(arrived)[0]).toBe("tuxedo");
		expect(order(arrived).at(-1)).toBe("ragdoll");
		for (const { coat, x } of now.cats) {
			expect(isLit(now, { x, height: -rowOf(coat) }), coat).toBe(true);
		}
	});

	it("stays in the room", () => {
		for (const to of [-1, 0, 1, 2]) {
			const { x, wide } = does(room, { type: "light", to }).light;
			expect(x).toBeGreaterThanOrEqual(0);
			expect(x + wide * 0.6).toBeLessThanOrEqual(WIDTH);
		}
	});

	it("CAT-04 goes on by itself when nobody does anything", () => {
		expect(wait(room, 13.9).light).toStrictEqual(room.light);
		const later = wait(room, 14.2);
		expect(later.light.part).not.toBe(room.light.part);
		expect(later.idle).toBeLessThan(1);
		const places = new Set<number>();
		let now = room;
		for (let count = 0; count < 4; count += 1) {
			now = wait(now, 14.2);
			places.add(now.light.part);
		}
		expect(places.size).toBe(3);
	});

	it("CAT-04 waits for whoever is still there", () => {
		const busy = wait(act(wait(room, 13), { type: "hand", x: 5, height: 50 }), 13);
		expect(busy.light.part).toBe(room.light.part);
	});
});

describe("CAT-05 stroking", () => {
	it("makes a cat close its eyes", () => {
		const happy = stroke(wait(room, 1), "siamese", 6);
		const cat = catOf(happy, "siamese");
		expect(cat.joy).toBeGreaterThan(0);
		expect(lookOf(cat, happy)).toMatchObject({ pose: "sit", eyes: "shut" });
		expect(catOf(wait(happy, 1.2), "siamese").joy).toBe(0);
	});

	it("makes the ragdoll, and only that one, show its belly", () => {
		for (const coat of COATS.filter((one) => one !== "calico")) {
			const happy = stroke(room, coat, 30);
			expect(poseOf(happy, coat) === "belly", coat).toBe(coat === "ragdoll");
		}
	});

	it("is enough for the calico at some point, and it comes back later", () => {
		const some = stroke(room, "calico", 15);
		expect(catOf(some, "calico").sulks).toBe(0);
		const annoyed = act(stroke(room, "calico", 30), { type: "away" });
		expect(catOf(annoyed, "calico")).toMatchObject({ joy: 0, strokes: 0 });
		expect(catOf(annoyed, "calico").sulks).toBeGreaterThan(5);
		const gone = wait(annoyed, 4.5);
		expect(poseOf(gone, "calico")).toBe("turned");
		expect(catOf(gone, "calico").x).toBeGreaterThan(catOf(room, "calico").x + 20);
		// It cannot be stroked now.
		expect(catOf(act(gone, { type: "stroke", coat: "calico" }), "calico").joy).toBe(0);
		expect(Math.abs(catOf(wait(gone, 9), "calico").x - catOf(room, "calico").x)).toBeLessThan(1);
	});

	it("CAT-12 is also a touch", () => {
		const touched = act(room, { type: "stroke", coat: "tuxedo" });
		expect(touched.cats.filter(({ joy }) => joy > 0).map(({ coat }) => coat)).toStrictEqual([
			"tuxedo",
		]);
		expect(nearest(room.cats, 0)).toBe("ginger");
		expect(nearest(room.cats, WIDTH)).toBe("calico");
	});

	it("does nothing from far away, or with a hand that is still", () => {
		const { x } = catOf(room, "siamese");
		const near = act(room, { type: "hand", x, height: 60 });
		const over = act(near, { type: "hand", x: x + 2, height: 60 });
		expect(over.cats).toStrictEqual(room.cats);
		const still = does(room, { type: "hand", x, height: 18 }, { type: "hand", x, height: 18 });
		expect(still.cats).toStrictEqual(room.cats);
	});
});

describe("CAT-06 a cat in the hand", () => {
	const { x } = catOf(room, "ginger");
	const held = wait(
		does(
			room,
			{ type: "hand", x, height: 20 },
			{ type: "grab", thing: "ginger" },
			{ type: "hand", x: 90, height: 70 },
		),
		0.5,
	);

	it("hangs from it, and gets longer", () => {
		expect(catOf(held, "ginger")).toMatchObject({ mood: "held", x: 90 });
		expect(catOf(held, "ginger").y).toBeGreaterThan(30);
		const [soon, later] = [held, wait(held, 1)].map(
			(now) => lookOf(catOf(now, "ginger"), now).stretch,
		);
		expect(soon).toBeGreaterThanOrEqual(8);
		expect(later).toBe(9);
	});

	it("falls on its feet, and walks back into the light", () => {
		const falling = tick(act(held, { type: "drop" }));
		expect(poseOf(falling, "ginger")).toBe("hang");
		const down = wait(falling, 1);
		expect(catOf(down, "ginger").y).toBe(0);
		expect(["rest", "notice"]).toContain(catOf(down, "ginger").mood);
		expect(Math.abs(catOf(wait(down, 9), "ginger").x - x)).toBeLessThan(1);
	});

	it("falls too when the hand goes away", () => {
		expect(catOf(tick(act(held, { type: "away" })), "ginger").mood).toBe("fall");
	});

	it("never goes through the floor", () => {
		const low = wait(act(held, { type: "hand", x: 90, height: -80 }), 0.2);
		expect(catOf(low, "ginger").y).toBe(0);
	});

	it.each([
		[-200, 10],
		[9, 10],
		[11, 11],
		[room.width - 11, room.width - 11],
		[room.width - 9, room.width - 10],
		[room.width + 200, room.width - 10],
	])("never leaves the room: a hand at %d holds it at %d", (to, edge) => {
		const far = tick(act(held, { type: "hand", x: to, height: 40 }));
		expect(catOf(far, "ginger").x).toBe(edge);
	});
});

describe("CAT-07 something quick on the floor", () => {
	const teased = (() => {
		let now = wait(room, 1);
		const { x } = catOf(now, "tuxedo");
		for (let count = 0; count < 10; count += 1) {
			now = tick(act(now, { type: "hand", x: x + (count % 2 === 0 ? 30 : 36), height: -14 }));
		}
		return now;
	})();

	it("makes the two hunters crouch, and nobody else", () => {
		expect(moodsOf(teased)).toStrictEqual({
			ginger: "rest",
			siamese: "stalk",
			calico: "rest",
			tuxedo: "stalk",
			ragdoll: "rest",
		});
		expect(poseOf(teased, "tuxedo")).toBe("crouch");
		expect(catOf(teased, "tuxedo").looksRight).toBe(true);
	});

	it("is leapt at", () => {
		let now = teased;
		let highest = 0;
		for (let count = 0; count < 45; count += 1) {
			const way = count % 2 === 0 ? 0 : 6;
			now = tick(act(now, { type: "hand", x: catOf(teased, "tuxedo").x + 30 + way, height: -14 }));
			highest = Math.max(highest, catOf(now, "tuxedo").y);
		}
		expect(highest).toBeGreaterThan(5);
		expect(Math.abs(catOf(now, "tuxedo").x - catOf(teased, "tuxedo").x - 33)).toBeLessThan(8);
	});

	it("is only a hand when it is slow, or high up", () => {
		for (const [step, height] of [
			[1, -14],
			[8, 40],
		] as const) {
			let now = wait(room, 1);
			for (let count = 0; count < 20; count += 1) {
				now = tick(act(now, { type: "hand", x: 60 + (count % 2) * step, height }));
			}
			expect(moodsOf(now)["tuxedo"]).toBe("rest");
		}
	});
});

describe("CAT-08 a piece of the light", () => {
	it("jumps, rolls and is caught, and is gone after a while", () => {
		let now = act(wait(room, 1), { type: "ball", x: 170 });
		expect(now.ball).toMatchObject({ x: 170, y: 1 });
		let [caught, highest] = [0, 0];
		for (let count = 0; count < 15.9 * TICKS_PER_SECOND; count += 1) {
			const before = now.ball!;
			now = tick(now);
			highest = Math.max(highest, now.ball!.y);
			expect(now.ball!.x).toBeGreaterThanOrEqual(3);
			expect(now.ball!.x).toBeLessThanOrEqual(WIDTH - 3);
			caught += Math.abs(now.ball!.drift) === 55 && Math.abs(before.drift) !== 55 ? 1 : 0;
		}
		expect(highest).toBeGreaterThan(20);
		expect(caught).toBeGreaterThan(1);
		expect(wait(now, 0.2).ball).toBeUndefined();
	});

	it("comes back from the walls", () => {
		for (const x of [4, WIDTH - 4]) {
			const now = wait(act(room, { type: "ball", x }), 0.5);
			expect(Math.abs(now.ball!.x - WIDTH / 2)).toBeLessThan(Math.abs(x - WIDTH / 2));
		}
	});
});

describe("CAT-09 the box", () => {
	const moved = does(
		room,
		{ type: "hand", x: room.box.x, height: -6 },
		{ type: "grab", thing: "box" },
		{ type: "hand", x: 100, height: 0 },
	);

	it("goes with the hand, and never through the floor or out of the room", () => {
		expect(tick(moved).box).toMatchObject({ x: 100, y: 6 });
		expect(tick(act(moved, { type: "hand", x: -40, height: -40 })).box).toMatchObject({
			x: 14,
			y: 0,
		});
		expect(tick(act(moved, { type: "hand", x: 900, height: 0 })).box.x).toBe(WIDTH - 14);
	});

	it("belongs to the closest cat as soon as it stands in a new place", () => {
		const dropped = act(tick(moved), { type: "drop" });
		expect(dropped.box.cat).toBe("ginger");
		const later = wait(dropped, 8);
		expect(isBoxed(catOf(later, "ginger"), later)).toBe(true);
		expect(catOf(later, "ginger").x).toBeCloseTo(100, 0);
		expect(poseOf(wait(later, 5), "ginger")).toBe("sit");
		// Nobody else gets it, and it goes with its owner.
		const again = does(
			later,
			{ type: "grab", thing: "box" },
			{ type: "hand", x: 220, height: 0 },
			{ type: "drop" },
		);
		expect(again.box.cat).toBe("ginger");
		expect(catOf(wait(act(later, { type: "light", to: 0.9 }), 5), "ginger").x).toBeCloseTo(100, 0);
	});

	it("is free again when its owner is picked up", () => {
		const later = wait(act(tick(moved), { type: "away" }), 8);
		expect(later.box.cat).toBe("ginger");
		expect(act(later, { type: "grab", thing: "ginger" }).box.cat).toBeUndefined();
		expect(act(later, { type: "grab", thing: "calico" }).box.cat).toBe("ginger");
	});
});

describe("CAT-10 a cat that is awake", () => {
	it("looks at the hand", () => {
		const eyesOf = (x: number) => {
			let now = act(room, { type: "hand", x, height: 40 });
			// It may blink just now.
			while (lookOf(catOf(now, "calico"), now).eyes === "shut") {
				now = tick(now);
			}
			return lookOf(catOf(now, "calico"), now).eyes;
		};
		const { x } = catOf(room, "calico");
		expect([eyesOf(x - 60), eyesOf(x), eyesOf(x + 60)]).toStrictEqual([-1, 0, 1]);
	});

	it("blinks slowly at a hand that rests on it", () => {
		const { x } = catOf(room, "calico");
		const near = act(room, { type: "hand", x, height: 20 });
		const shut = Array.from({ length: 90 }, (_, count) => {
			const now = wait(near, (count + 1) / TICKS_PER_SECOND);
			return lookOf(catOf(now, "calico"), now).eyes === "shut";
		});
		expect(shut.slice(44, 74).every(Boolean)).toBe(true);
		expect(shut.filter(Boolean).length).toBeLessThan(45);
	});

	it("lies down and falls asleep, except the calico", () => {
		const late = wait({ ...room, idle: -99 }, 20);
		expect(COATS.map((coat) => poseOf(late, coat))).toStrictEqual([
			"sleep",
			"sleep",
			"sit",
			"sleep",
			"sleep",
		]);
	});
});

test("CAT-11 everybody wakes up and looks when a visitor says hello", () => {
	const asleep = wait({ ...room, idle: -99 }, 20);
	const called = tick(act(asleep, { type: "call" }));
	for (const cat of called.cats) {
		expect(lookOf(cat, called)).toMatchObject({ pose: "sit", eyes: 0 });
	}
	expect(wait(called, 3).greets).toBe(0);
	// Who is on the way goes on.
	const walking = wait(act(room, { type: "light", to: 0.2 }), 1.5);
	expect(moodsOf(act(walking, { type: "call" }))).toStrictEqual(moodsOf(walking));
});

describe("what a finger gets hold of", () => {
	it("is the cat, its box, or nothing", () => {
		for (const { coat, x } of room.cats) {
			expect(thingAt(room, { x, height: 6 - rowOf(coat) }), coat).toBe(coat);
		}
		expect(thingAt(room, { x: room.box.x, height: -8 })).toBe("box");
		expect(thingAt(room, { x: room.box.x, height: 4 })).toBeUndefined();
		expect(thingAt(room, { x: room.box.x - 20, height: -8 })).toBeUndefined();
		expect(thingAt(room, { x: 10, height: 0 })).toBeUndefined();
	});

	it("is the tail too, on the side where it is", () => {
		const { x } = catOf(room, "ginger");
		const alone = { ...room, cats: [catOf(room, "ginger")] };
		expect(thingAt(alone, { x: x - 16, height: 12 })).toBe("ginger");
		expect(thingAt(alone, { x: x + 21, height: 12 })).toBeUndefined();
	});

	it("is whoever is in front", () => {
		const cats = room.cats.map((cat) => ({ ...cat, x: 100 }));
		expect(thingAt({ ...room, cats }, { x: 100, height: -4 })).toBe("ragdoll");
	});
});

test("CAT-17 a visitor who wants no movement sees where everybody ends up", () => {
	expect(settle(room).cats.map(({ x }) => x)).toStrictEqual(room.cats.map(({ x }) => x));
	const after = settle(does(room, { type: "light", to: 0.2 }, { type: "ball", x: 100 }));
	expect(after.ball).toBeUndefined();
	expect(after.light.part).toBe(0.2);
	for (const { coat, x, mood } of after.cats) {
		expect(mood).toBe("rest");
		expect(isLit(after, { x, height: -rowOf(coat) }), coat).toBe(true);
	}
	const held = settle(
		does(room, { type: "grab", thing: "calico" }, { type: "hand", x: 40, height: 60 }),
	);
	expect(catOf(held, "calico")).toMatchObject({ x: 40, mood: "held" });
});

test("the same visit always goes the same way", async () => {
	const visit: Readonly<Record<number, RoomEvent>> = {
		20: { type: "light", to: 0.3 },
		140: { type: "hand", x: 90, height: 12 },
		141: { type: "hand", x: 96, height: 12 },
		150: { type: "grab", thing: "siamese" },
		158: { type: "hand", x: 60, height: 66 },
		170: { type: "drop" },
		171: { type: "away" },
		200: { type: "ball", x: 110 },
		500: { type: "hand", x: 71, height: 0 },
		501: { type: "grab", thing: "box" },
		506: { type: "hand", x: 190, height: 9 },
		512: { type: "away" },
		600: { type: "light", to: 0.8 },
		700: { type: "stroke", coat: "ragdoll" },
		760: { type: "call" },
	};
	let now = room;
	const lines: string[] = [];
	for (let count = 0; count < 1500; count += 1) {
		const event = visit[count];
		if (event) {
			now = act(now, event);
			lines.push(JSON.stringify(event));
		}
		now = tick(now);
		if (count % 12 === 0) {
			const cats = describeCats(now);
			const ball = now.ball ? ` ball ${round(now.ball.x)},${round(now.ball.y)}` : "";
			lines.push(
				`${round(now.time)} light ${round(now.light.x)} box ${round(now.box.x)},${round(now.box.y)}${ball} | ${cats.join(" | ")}`,
			);
		}
	}
	await expect(lines.join("\n")).toMatchFileSnapshot("./__snapshots__/visit.txt");
});
