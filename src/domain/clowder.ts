/**
 * A clowder is what a group of cats is called. This one lives in a room with one patch of light, a
 * cardboard box, and visitors.
 *
 * All lengths are pixels of the drawing. A room is a value: events and time give a new one, so the
 * same visit always goes the same way.
 */
import { CALM, COATS, drawCat, type Coat, type Look } from "./cats.ts";
import { think, type Mood } from "./mood.ts";

export const TICKS_PER_SECOND = 30;
const TICK = 1 / TICKS_PER_SECOND;

interface Habit {
	/** Its place in the light, from the middle, as a part of the width of the light. */
	readonly place: number;
	/** How far in front of the middle of the room it lies. */
	readonly row: number;
	readonly speed: number;
	/** Seconds until it gets up to follow the light. */
	readonly waits: number;
	/** Seconds until it lies down, and until it sleeps. */
	readonly lies: number;
	readonly sleeps: number;
	readonly hunts: boolean;
	/** How much stroking it takes until it has had enough. */
	readonly patience: number;
}

const BACK = -9;
const FRONT = 10;
const NEVER = Infinity;

/** Each cat has a temper of its own. */
const HABITS: Readonly<Record<Coat, Habit>> = {
	ginger: {
		place: -0.34,
		row: BACK,
		speed: 15,
		waits: 0.9,
		lies: 1.6,
		sleeps: 4,
		hunts: false,
		patience: NEVER,
	},
	siamese: {
		place: 0.02,
		row: BACK,
		speed: 30,
		waits: 0.4,
		lies: 9,
		sleeps: 16,
		hunts: true,
		patience: NEVER,
	},
	calico: {
		place: 0.37,
		row: BACK,
		speed: 21,
		waits: 1.7,
		lies: NEVER,
		sleeps: NEVER,
		hunts: false,
		patience: 90,
	},
	tuxedo: {
		place: -0.14,
		row: FRONT,
		speed: 44,
		waits: 0.15,
		lies: 1.6,
		sleeps: 11,
		hunts: true,
		patience: NEVER,
	},
	ragdoll: {
		place: 0.23,
		row: FRONT,
		speed: 12,
		waits: 1.2,
		lies: 0.3,
		sleeps: 7,
		hunts: false,
		patience: NEVER,
	},
};

export interface Cat {
	readonly coat: Coat;
	readonly x: number;
	/** How far its paws are above the ground, and how fast it goes up and to the side in the air. */
	readonly y: number;
	readonly rise: number;
	readonly drift: number;
	readonly mood: Mood;
	/** Seconds in this mood. */
	readonly since: number;
	readonly looksRight: boolean;
	readonly stride: number;
	/** Seconds for which it still enjoys being stroked, and how much of that it has had. */
	readonly joy: number;
	readonly strokes: number;
	/** Seconds for which it wants to be left alone. */
	readonly sulks: number;
}

/** What a hand can hold. */
export type Thing = Coat | "box";

interface Hand {
	readonly x: number;
	/** Above the middle of the floor. */
	readonly height: number;
	/** How fast it moves, evened out over a moment. */
	readonly speed: number;
	/** Seconds since it last moved. */
	readonly still: number;
	readonly holds?: Thing | undefined;
}

export interface Ball {
	readonly x: number;
	readonly y: number;
	readonly rise: number;
	readonly drift: number;
	/** Seconds for which it stays. */
	readonly left: number;
}

export interface Box {
	readonly x: number;
	readonly y: number;
	readonly rise: number;
	/** Whose it is, and whether that one has got there. */
	readonly cat?: Coat | undefined;
	readonly isTaken: boolean;
}

export interface Room {
	readonly width: number;
	readonly time: number;
	readonly light: {
		/** Where its middle is, where it goes, and how wide it is. */
		readonly x: number;
		readonly to: number;
		readonly wide: number;
		/** Where it was sent, from the left end of the room, 0, to the right one, 1. */
		readonly part: number;
	};
	/** Seconds since a visitor did something. */
	readonly idle: number;
	/** Seconds for which all of them look at the visitor who said hello. */
	readonly greets: number;
	readonly cats: readonly Cat[];
	readonly box: Box;
	readonly ball?: Ball | undefined;
	readonly hand?: Hand | undefined;
}

export type RoomEvent =
	/** The light goes to a place between the left end of the room, 0, and the right one, 1. */
	| { readonly type: "light"; readonly to: number }
	| { readonly type: "hand"; readonly x: number; readonly height: number }
	| { readonly type: "away" }
	| { readonly type: "grab"; readonly thing: Thing }
	| { readonly type: "drop" }
	| { readonly type: "stroke"; readonly coat: Coat }
	/** A piece of the light jumps out of the floor. */
	| { readonly type: "ball"; readonly x: number }
	/** Somebody says hello. */
	| { readonly type: "call" };

export const BOX = { row: 12, width: 27, height: 11 } as const;
/** How far below the hand the paws of a cat hang, and the floor of a box. */
const ARM = 24;
const GRAVITY = 220;
/** The light on the floor leans, so its middle is a little to the right of where it begins. */
export const LEAN = 17;
/** The floor that the light falls on goes this far up from its middle, and is this deep. */
export const FLOOR = { above: 20, deep: 36 } as const;
/** Left alone, the light goes on by itself, like any afternoon. */
const IDLE_SECONDS = 14;
const AFTERNOON = [0.3, 0.72, 0.5];
const BALL_SECONDS = 16;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export const rowOf = (coat: Coat): number => HABITS[coat].row;

const lightAt = (width: number, wide: number, part: number) =>
	clamp(
		part * width - LEAN,
		Math.min(wide * 0.4, width / 2 - LEAN),
		Math.max(width - wide * 0.62, width / 2 - LEAN),
	);

const placeOf = (coat: Coat, { x, wide }: { readonly x: number; readonly wide: number }) =>
	x + LEAN * 0.6 + HABITS[coat].place * wide;

/**
 * Where the light falls at first, how wide it is, and how far to its left the box stands, as a part
 * of that width: on a narrow screen and on a wide one.
 */
export const START = {
	narrow: { part: 0.5, wide: 92, box: 0.34 },
	wide: { part: 0.66, wide: 128, box: 0.8 },
} as const;

/** The pattern of the floor repeats after this many pixels, so a picture of it has to keep step. */
export const PATTERN = 4;

/** Everybody is in the light already when a visitor comes in. */
export const furnish = (width: number, start: keyof typeof START): Room => {
	const { part, wide, box } = START[start];
	const x = Math.round((width * part) / PATTERN) * PATTERN - LEAN;
	return {
		width,
		time: 0,
		light: { x, to: x, wide, part },
		idle: 0,
		greets: 0,
		cats: COATS.map((coat) => ({
			coat,
			x: placeOf(coat, { x, wide }),
			y: 0,
			rise: 0,
			drift: 0,
			mood: "rest",
			// The slow ones have been here for a while.
			since: HABITS[coat].speed < 20 ? 6 : 0,
			looksRight: HABITS[coat].place < 0,
			stride: 0,
			joy: 0,
			strokes: 0,
			sulks: 0,
		})),
		box: { x: Math.max(16, x - wide * box), y: 0, rise: 0, isTaken: false },
	};
};

const isOver = ({ x, height }: Hand, cat: Cat) => {
	const up = height + rowOf(cat.coat) - cat.y;
	return Math.abs(x - cat.x) < 13 && up > -2 && up < 24;
};

const stroked = (cat: Cat, amount: number, joy: number): Cat => {
	if (cat.sulks > 0 || cat.mood === "held" || cat.mood === "leap") {
		return cat;
	}
	const strokes = cat.strokes + amount;
	return strokes > HABITS[cat.coat].patience
		? { ...cat, strokes: 0, joy: 0, sulks: 6 }
		: { ...cat, strokes, joy: Math.max(cat.joy, joy) };
};

/** Who is closest to a place, of those who want company. */
export const nearest = (cats: readonly Cat[], x: number): Coat | undefined =>
	cats
		.filter(({ sulks }) => sulks === 0)
		.toSorted((one, other) => Math.abs(one.x - x) - Math.abs(other.x - x))[0]?.coat;

const send = (room: Room, part: number): Room => {
	const { light, width } = room;
	return { ...room, light: { ...light, part, to: lightAt(width, light.wide, part) } };
};

const moveHand = (room: Room, x: number, height: number): Room => {
	const { hand, cats } = room;
	const way = hand ? Math.hypot(x - hand.x, height - hand.height) : 0;
	const next: Hand = {
		x,
		height,
		speed: (hand?.speed ?? 0) + way * 4,
		still: 0,
		holds: hand?.holds,
	};
	return {
		...room,
		hand: next,
		cats:
			next.holds === undefined && way > 0
				? cats.map((cat) => (isOver(next, cat) ? stroked(cat, way, 0.9) : cat))
				: cats,
	};
};

const grab = (room: Room, thing: Thing): Room => ({
	...room,
	hand: { x: 0, height: 0, speed: 0, still: 0, ...room.hand, holds: thing },
	// Whoever sits in the box and is picked up has left it.
	box: room.box.cat === thing ? { ...room.box, cat: undefined, isTaken: false } : room.box,
});

const drop = (room: Room): Room => ({
	...room,
	hand: room.hand && { ...room.hand, speed: 0, holds: undefined },
	// A box in a new place is a new box.
	box:
		room.hand?.holds === "box"
			? { ...room.box, cat: room.box.cat ?? nearest(room.cats, room.box.x) }
			: room.box,
});

const wake = (cat: Cat): Cat => (cat.mood === "rest" ? { ...cat, since: 0 } : cat);

const happen = (room: Room, event: RoomEvent): Room => {
	switch (event.type) {
		case "light": {
			return send(room, event.to);
		}
		case "hand": {
			return moveHand(room, event.x, event.height);
		}
		case "away": {
			return { ...drop(room), hand: undefined };
		}
		case "grab": {
			return grab(room, event.thing);
		}
		case "drop": {
			return drop(room);
		}
		case "stroke": {
			return {
				...room,
				cats: room.cats.map((cat) => (cat.coat === event.coat ? stroked(cat, 30, 1.6) : cat)),
			};
		}
		case "ball": {
			const drift = event.x < room.width / 2 ? 14 : -14;
			return { ...room, ball: { x: event.x, y: 1, rise: 110, drift, left: BALL_SECONDS } };
		}
		case "call": {
			return { ...room, greets: 2.6, cats: room.cats.map(wake) };
		}
	}
};

export const act = (room: Room, event: RoomEvent): Room => ({ ...happen(room, event), idle: 0 });

/** Goes up and down, and stops on the ground. */
const flight = (y: number, rise: number) => {
	const next = y + rise * TICK;
	return next <= 0 ? { y: 0, rise: 0 } : { y: next, rise: rise - GRAVITY * TICK };
};

/** Whether a cat sits in the box, so that only its upper half is to be seen. */
export const isBoxed = ({ coat }: Cat, { box }: Room): boolean => box.isTaken && box.cat === coat;

/** Its owner has to walk to the box. From then on it goes where the box goes. */
const isTaken = (box: Box, cats: readonly Cat[]): boolean =>
	box.isTaken ||
	cats.some(({ coat, mood, x }) => coat === box.cat && mood === "rest" && Math.abs(x - box.x) < 1);

/** Where something moves that a cat would like to catch: the ball, or a hand that is quick and low. */
const preyIn = ({ ball, hand }: Room): number | undefined =>
	ball && ball.y < 12
		? ball.x
		: hand && hand.holds === undefined && hand.speed > 90 && Math.abs(hand.height) < 18
			? hand.x
			: undefined;

const aimOf = (cat: Cat, { light, box, width }: Room): number =>
	cat.sulks > 0
		? // As far from the hand as it takes to make a point.
			clamp(light.to + LEAN + light.wide * 0.62, 12, width - 12)
		: box.cat === cat.coat
			? box.x
			: placeOf(cat.coat, { x: light.to, wide: light.wide });

/** Whether a cat sees something to catch, and has the temper for it. */
const isTempted = (cat: Cat, room: Room, prey: number | undefined): boolean =>
	HABITS[cat.coat].hunts &&
	room.box.cat !== cat.coat &&
	prey !== undefined &&
	Math.abs(prey - cat.x) < 60 &&
	// After a leap it catches its breath.
	(cat.mood !== "rest" || cat.since > 0.5);

/** What a cat does in each mood, in one tick. */
const MOVES: Readonly<
	Record<Mood, (cat: Cat, room: Room, aim: number, prey: number | undefined) => Partial<Cat>>
> = {
	held: ({ coat, x: before }, { hand }) => {
		const { x = before, height = 0 } = hand ?? {};
		return { x, y: Math.max(0, height + rowOf(coat) - ARM), rise: 0, drift: x - before };
	},
	fall: ({ y, rise }) => flight(y, rise),
	leap: (cat, { width }, _aim, prey = cat.x) => {
		const isOff = cat.since === 0;
		// Just far enough to land on it, if it stays where it is.
		const drift = isOff ? clamp(prey - cat.x, -46, 46) / 0.55 : cat.drift;
		return {
			x: clamp(cat.x + drift * TICK, 10, width - 10),
			...flight(cat.y, isOff ? GRAVITY * 0.275 : cat.rise),
			drift,
			looksRight: drift > 0,
		};
	},
	stalk: ({ x, looksRight }, _room, _aim, prey) => ({
		looksRight: prey === undefined ? looksRight : prey > x,
	}),
	go: ({ coat, x, stride }, _room, aim) => {
		const way = aim - x;
		const step = Math.min(HABITS[coat].speed, Math.abs(way) * 3 + 5) * TICK;
		return {
			x: x + clamp(way, -step, step),
			looksRight: way > 0,
			stride: (stride + step / 13) % 1,
		};
	},
	rest: (cat, room) => ({
		x: isBoxed(cat, room) ? room.box.x : cat.x,
		looksRight: cat.since === 0 && cat.sulks === 0 ? HABITS[cat.coat].place < 0 : cat.looksRight,
	}),
	notice: () => ({}),
};

const live = (cat: Cat, room: Room): Cat => {
	const aim = aimOf(cat, room);
	const prey = preyIn(room);
	const mood = think(cat.mood, {
		isHeld: room.hand?.holds === cat.coat,
		isUp: cat.y > 0,
		isThere: Math.abs(aim - cat.x) < 1 || isBoxed(cat, room),
		isStroked: cat.joy > 0,
		seesPrey: isTempted(cat, room, prey),
		isDone: cat.since > (cat.mood === "stalk" ? 0.55 : HABITS[cat.coat].waits),
	});
	const now: Cat = {
		...cat,
		mood,
		since: mood === cat.mood ? cat.since + TICK : 0,
		joy: Math.max(0, cat.joy - TICK),
		sulks: Math.max(0, cat.sulks - TICK),
		strokes: cat.joy > 0 ? cat.strokes : 0,
	};
	return { ...now, ...MOVES[mood](now, room, aim, prey) };
};

const roll = (ball: Ball, cats: readonly Cat[], { width }: Room): Ball | undefined => {
	const left = ball.left - TICK;
	if (left <= 0) {
		return undefined;
	}
	const catcher = cats.find(
		({ mood, since, x, y }) =>
			mood === "rest" && since === 0 && y === 0 && Math.abs(x - ball.x) < 16 && ball.y < 6,
	);
	if (catcher) {
		// It gets a slap away from the cat, or away from the wall that is near.
		const isLeft = ball.x > width - 40 || (ball.x >= 40 && ball.x < catcher.x);
		return { ...ball, left, y: 1, rise: 70, drift: isLeft ? -55 : 55 };
	}
	const { y, rise } = flight(ball.y, ball.rise);
	const isDown = ball.y > 0 && y === 0;
	const speed = ball.drift * (y > 0 ? 1 : 0.985);
	const x = ball.x + speed * TICK;
	const isOut = x < 3 || x > width - 3;
	return {
		left,
		x: clamp(x, 3, width - 3),
		y,
		rise: isDown && ball.rise < -40 ? ball.rise * -0.55 : rise,
		drift: isOut ? -speed : speed,
	};
};

/** One thirtieth of a second goes by. */
export const tick = (room: Room): Room => {
	const isLeftAlone = room.idle > IDLE_SECONDS;
	const now = isLeftAlone
		? send(room, AFTERNOON[Math.floor(room.time / IDLE_SECONDS) % AFTERNOON.length] ?? 0.5)
		: room;
	const { light, hand, ball } = now;
	const isBoxHeld = hand?.holds === "box";
	const moved: Room = {
		...now,
		time: room.time + TICK,
		idle: isLeftAlone ? 0 : room.idle + TICK,
		greets: Math.max(0, room.greets - TICK),
		light: { ...light, x: light.x + (light.to - light.x) * 0.1 },
		hand: hand && { ...hand, speed: hand.speed * 0.86, still: hand.still + TICK },
		box: isBoxHeld
			? {
					...room.box,
					x: clamp(hand.x, 14, room.width - 14),
					y: Math.max(0, hand.height + BOX.row - 6),
					rise: 0,
				}
			: { ...room.box, ...flight(room.box.y, room.box.rise) },
	};
	const cats = moved.cats.map((cat) => live(cat, moved));
	const box = { ...moved.box, isTaken: isTaken(moved.box, cats) };
	return { ...moved, cats, box, ball: ball && roll(ball, cats, moved) };
};

/** Where something lies on the picture: from its left end, and up from the middle of the floor. */
interface Place {
	readonly x: number;
	readonly height: number;
}

/** Whether a place on the floor is in the light. */
export const isLit = ({ light: { x, wide } }: Room, place: Place): boolean => {
	const down = FLOOR.above - place.height;
	return down >= 0 && down <= FLOOR.deep && Math.abs(place.x - x - (down * LEAN) / 18) <= wide / 2;
};

/** Until nobody has anywhere to go, for a visitor who wants to see no movement. */
export const settle = (room: Room): Room => {
	let now = room;
	for (let count = 0; count < TICKS_PER_SECOND * 60; count += 1) {
		// Time that nobody sees is no time in which nobody did anything.
		now = { ...tick(now), idle: 0 };
		if (
			now.cats.every(({ mood, joy }) => (mood === "rest" || mood === "held") && joy === 0) &&
			now.ball === undefined
		) {
			return now;
		}
	}
	return now;
};

/** Now and then, each cat at a time of its own. */
const every = (seconds: number, long: number, time: number) => time % seconds < long;

/** How far in front of the middle of the floor its paws are. In the box, they are inside. */
export const standsOn = (cat: Cat, room: Room): number =>
	isBoxed(cat, room) ? BOX.row - 4 - room.box.y : rowOf(cat.coat);

/** On which side of a cat something is, as it sees it. */
const sideOf = (cat: Cat, x: number | undefined): -1 | 0 | 1 => {
	if (x === undefined || Math.abs(x - cat.x) < 14) {
		return 0;
	}
	// A cat that looks to the right is the same one in a mirror.
	return x > cat.x === cat.looksRight ? -1 : 1;
};

/** What a cat looks like that stays where it is. */
const atRest = (cat: Cat, room: Room, look: Look, awake: Look): Look => {
	const { coat, since, joy, strokes, sulks } = cat;
	const { lies, sleeps } = HABITS[coat];
	const { hand } = room;
	const isIn = isBoxed(cat, room);
	const pose = since > lies && !isIn ? "lie" : "sit";
	if (sulks > 0) {
		return { ...look, pose: "turned" };
	}
	if (joy > 0) {
		const rolls = coat === "ragdoll" && strokes > 60 && !isIn;
		return { ...look, pose: rolls ? "belly" : pose, eyes: "shut" };
	}
	if (room.greets > 0) {
		return look;
	}
	if (hand && hand.still > 1.4 && hand.still < 2.6 && isOver(hand, cat)) {
		// A slow blink is how a cat says that it trusts somebody.
		return { ...look, pose, eyes: "shut" };
	}
	return since > sleeps && !isIn ? { ...look, pose: "sleep", eyes: "shut" } : { ...awake, pose };
};

export const lookOf = (cat: Cat, room: Room): Look => {
	const { coat, mood, since, stride, drift } = cat;
	// Each has a clock of its own, so that they never blink together.
	const time = room.time + HABITS[coat].place * 23 + 20;
	const look: Look = {
		...CALM,
		coat,
		pose: "sit",
		stride,
		sway: Math.sin(time * 1.6),
		isFull: Math.sin(time * 1.9) > 0,
		isEarDown: every(4.7, 0.12, time),
	};
	const awake: Look = {
		...look,
		eyes: every(3.9, 0.13, time) ? "shut" : sideOf(cat, preyIn(room) ?? room.hand?.x),
	};
	switch (mood) {
		case "held": {
			const stretch = clamp(since * 20, 0, 9);
			return { ...look, pose: "hang", stretch, sway: clamp(drift, -1, 1) };
		}
		case "fall": {
			return { ...look, pose: "hang", stretch: 3 };
		}
		case "leap": {
			return { ...look, pose: "leap", eyes: -1 };
		}
		case "stalk": {
			return { ...look, pose: "crouch", eyes: -1, sway: Math.sin(since * 34) };
		}
		case "go": {
			return { ...look, pose: "walk", eyes: -1 };
		}
		case "notice": {
			return awake;
		}
		case "rest": {
			return atRest(cat, room, look, awake);
		}
	}
};

/** What a hand would get hold of at a place, from the front to the back. A finger is not exact. */
export const thingAt = (room: Room, { x, height }: Place): Thing | undefined => {
	const { box } = room;
	const boxUp = height + BOX.row - box.y;
	if (Math.abs(x - box.x) <= BOX.width / 2 && boxUp >= -2 && boxUp <= BOX.height) {
		return "box";
	}
	// The last one is drawn over the others.
	return room.cats.findLast((cat) => {
		const across = cat.looksRight ? cat.x - x : x - cat.x;
		const down = cat.y - height - standsOn(cat, room);
		return drawCat(lookOf(cat, room)).some(
			(pixel) => Math.abs(pixel.x - across) <= 2 && Math.abs(pixel.y - down) <= 2,
		);
	})?.coat;
};
