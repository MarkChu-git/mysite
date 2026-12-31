/**
 * The cats of the site, drawn on a grid of large pixels.
 *
 * Every picture of a cat comes from here: the ones that walk about, the one in the text, the icon
 * and the film that a shared link shows.
 */

/** From the back of the room to its front. */
export const COATS = ["ginger", "siamese", "calico", "tuxedo", "ragdoll"] as const;
export type Coat = (typeof COATS)[number];

/** What a pixel is made of. `src/scene/cats/room.ts` gives each a colour. */
export type Ink =
	| "white"
	| "orange"
	| "rust"
	| "black"
	| "cream"
	| "brown"
	| "grey"
	| "beige"
	| "pink"
	| "blush"
	| "nose"
	| "mouth"
	| "eye"
	| "green"
	| "blue"
	| "lid";

/** The colour of each in good light. */
export const INK_COLOURS: Readonly<Record<Ink, readonly [number, number, number]>> = {
	white: [255, 247, 235],
	orange: [246, 158, 74],
	rust: [206, 104, 40],
	black: [66, 58, 80],
	cream: [240, 220, 192],
	brown: [98, 70, 68],
	grey: [142, 120, 124],
	beige: [226, 210, 198],
	pink: [246, 164, 160],
	blush: [255, 196, 180],
	nose: [240, 124, 138],
	mouth: [204, 146, 136],
	eye: [26, 20, 36],
	green: [214, 226, 96],
	blue: [96, 178, 255],
	lid: [48, 34, 44],
};

export type Pose =
	| "walk"
	| "sit"
	| "lie"
	| "sleep"
	| "crouch"
	| "leap"
	| "hang"
	| "belly"
	| "turned";

export interface Look {
	readonly coat: Coat;
	readonly pose: Pose;
	/** Where it looks: to its left, ahead or to its right. Or its eyes are shut. */
	readonly eyes: -1 | 0 | 1 | "shut";
	/** How far it is in its step, from 0 to 1. */
	readonly stride: number;
	/** How far its tail, its back or its legs are in what they do, from -1 to 1. */
	readonly sway: number;
	/** It breathes in. */
	readonly isFull: boolean;
	readonly isEarDown: boolean;
	/** How much longer it is while it hangs from a hand. */
	readonly stretch: number;
}

export const CALM: Omit<Look, "coat" | "pose"> = {
	eyes: 0,
	stride: 0,
	sway: 0,
	isFull: false,
	isEarDown: false,
	stretch: 0,
};

export interface Pixel {
	/** From the middle of the cat to the right, and from the ground it stands on down. */
	readonly x: number;
	readonly y: number;
	readonly ink: Ink;
	readonly isDark: boolean;
}

/** Letters of the faces below. A small one lies in the shade. */
const INKS: Readonly<Record<string, Ink>> = {
	W: "white",
	O: "orange",
	D: "rust",
	K: "black",
	A: "cream",
	B: "brown",
	G: "grey",
	P: "pink",
	C: "blush",
	N: "nose",
	M: "mouth",
};

export const FACE = { width: 15, height: 12 } as const;

/** Each face as it is drawn. The eyes come on top, in columns 3 and 11. */
const FACES: Readonly<Record<Coat, readonly string[]>> = {
	ginger: [
		".OO.........OO.",
		".OPO.......OPO.",
		".OPPO.....OPPO.",
		".OOODOODOODOOO.",
		".OOOODODODOOOO.",
		"OOOOOOODOOOOOOO",
		"OOOOOOOOOOOOOOO",
		"DOOOOOWWWOOOOOD",
		"OOCOOWWNWWOOCOO",
		"DOOOWMWMWMWOOOD",
		".oOOWWMWMWWOOo.",
		"...oowwwwwoo...",
	],
	siamese: [
		".BB.........BB.",
		".BPB.......BPB.",
		".BPPB.....BPPB.",
		".ABBAAAAAAABBA.",
		".AAAAAAAAAAAAA.",
		"AAAAAABBBAAAAAA",
		"AAAAABBBBBAAAAA",
		"AAAABBBBBBBAAAA",
		"AAABBBBNBBBBAAA",
		"AAAABBMBMBBAAAA",
		".aAAABBMBBAAAa.",
		"...aaabbbaaa...",
	],
	calico: [
		".OO.........KK.",
		".OPO.......KPK.",
		".OPPO.....KPPK.",
		".OOOOOWWWKKKKK.",
		".OOOOOWWWWKKKK.",
		"OOOOOWWWWWWKKKK",
		"OOOOOWWWWWWWWKK",
		"WOOOWWWWWWWWWWW",
		"WWCWWWWNWWWWCWW",
		"WWWWWMWMWMWWWWW",
		".wWWWWMWMWWWWw.",
		"...wwwwwwwww...",
	],
	tuxedo: [
		".KK.........KK.",
		".KPK.......KPK.",
		".KPPK.....KPPK.",
		".KKKKKKWKKKKKK.",
		".KKKKKWWWKKKKK.",
		"KKKKKKWWWKKKKKK",
		"KKKKKWWWWWKKKKK",
		"KKKKWWWWWWWKKKK",
		"KWCWWWWNWWWWCWK",
		"WWWWWMWMWMWWWWW",
		".wWWWWMWMWWWWw.",
		"...wwwwwwwww...",
	],
	ragdoll: [
		".GG.........GG.",
		".GPG.......GPG.",
		".GPPG.....GPPG.",
		".GGGGGGWGGGGGG.",
		".GGGGGWWWGGGGG.",
		"GGGGGGWWWGGGGGG",
		"WGGGGWWWWWGGGGW",
		"WWGGWWWWWWWGGWW",
		"WWCWWWWNWWWWCWW",
		"WWWWWMWMWMWWWWW",
		".wWWWWMWMWWWWw.",
		"...wwwwwwwww...",
	],
};

/** What is the same about a cat whatever it does. */
interface Fur {
	readonly iris: Ink;
	readonly leg: Ink;
	readonly paw: Ink;
	readonly chest: Ink;
	/** The tail from its root, 0, to its tip, 1. */
	readonly tail: (along: number) => Ink;
	/** The body from the chest, 0, to the tail, 1, and from the back, 0, to the belly, 1. */
	readonly coat: (along: number, down: number, x: number) => Ink;
	readonly isFluffy: boolean;
	/** How much more of it there is. */
	readonly weight: number;
}

type Spot = readonly [x: number, y: number, width: number, height: number, ink: Ink];
const spotted =
	(spots: readonly Spot[]) =>
	(along: number, down: number): Ink =>
		spots.find(
			([x, y, width, height]) => Math.hypot((along - x) / width, (down - y) / height) < 1,
		)?.[4] ?? "white";

/** Two columns of stripe and two between. */
const isStripe = (x: number) => ((x % 4) + 4) % 4 < 2;

const PLAIN = { leg: "white", paw: "white", chest: "white", isFluffy: false, weight: 0 } as const;
const FURS: Readonly<Record<Coat, Fur>> = {
	ginger: {
		...PLAIN,
		iris: "eye",
		leg: "orange",
		weight: 1,
		tail: (along) => (Math.floor(along * 9) % 3 === 2 ? "rust" : "orange"),
		coat: (along, down, x) =>
			down > 0.86 ? "white" : down < 0.42 && along > 0.3 && isStripe(x) ? "rust" : "orange",
	},
	siamese: {
		...PLAIN,
		iris: "blue",
		leg: "cream",
		paw: "brown",
		chest: "cream",
		tail: () => "brown",
		coat: (along, down) => (along > 0.9 && down < 0.5 ? "brown" : "cream"),
	},
	calico: {
		...PLAIN,
		iris: "eye",
		tail: (along) => (along < 0.45 ? "orange" : "black"),
		coat: spotted([
			[0.46, 0.1, 0.13, 0.65, "orange"],
			[0.7, 0, 0.14, 0.72, "black"],
			[0.98, 0.35, 0.16, 0.5, "orange"],
		]),
	},
	tuxedo: {
		...PLAIN,
		iris: "green",
		tail: (along) => (along > 0.82 ? "white" : "black"),
		coat: spotted([
			[0.5, 0.05, 0.17, 0.62, "black"],
			[0.93, 0.15, 0.2, 0.6, "black"],
		]),
	},
	ragdoll: {
		...PLAIN,
		iris: "blue",
		isFluffy: true,
		tail: () => "grey",
		coat: (along, down) => (along > 0.36 && down < 0.5 ? "beige" : "white"),
	},
};

/** One number for a place. The cats are drawn thirty times a second, too often to make up names. */
const ROW = 256;
const keyOf = (x: number, y: number) => y * ROW + x;
const AROUND = [-ROW - 1, -ROW, -ROW + 1, -1, 1, ROW - 1, ROW, ROW + 1];

/** A sheet of paper on which later strokes cover earlier ones. */
const sheet = () => {
	const pixels = new Map<number, Pixel>();
	return {
		pixels,
		put: (left: number, top: number, ink: Ink, isDark = false) => {
			const [x, y] = [Math.round(left), Math.round(top)];
			pixels.set(keyOf(x, y), { x, y, ink, isDark });
		},
	};
};
type Sheet = ReturnType<typeof sheet>;

const drawFace = (
	{ pixels, put }: Sheet,
	{ coat, eyes, isEarDown }: Look,
	x0: number,
	y0: number,
) => {
	const face = new Set<number>();
	const paint = (x: number, y: number, ink: Ink, isDark = false) => {
		face.add(keyOf(x0 + x, y0 + y));
		put(x0 + x, y0 + y, ink, isDark);
	};
	for (const [y, row] of FACES[coat].entries()) {
		for (const [x, letter] of row.split("").entries()) {
			const ink = INKS[letter.toUpperCase()];
			if (ink !== undefined && !(isEarDown && y === 0 && x > 7)) {
				paint(x, y, ink, letter !== letter.toUpperCase());
			}
		}
	}
	if (FURS[coat].isFluffy) {
		// Long fur stands out from the cheeks.
		for (const x of [-1, FACE.width]) {
			paint(x, 8, "white");
			paint(x, 9, "white", true);
		}
	}
	for (const x of [3, 11]) {
		if (eyes === "shut") {
			paint(x - 1, 7, "lid");
			paint(x + 1, 7, "lid");
			paint(x, 8, "lid");
		} else {
			paint(x + eyes, 6, FURS[coat].iris);
			paint(x + eyes, 7, FURS[coat].iris);
		}
	}
	// The fur around the head lies in its shade.
	for (const place of face) {
		for (const beside of AROUND) {
			const pixel = pixels.get(place + beside);
			if (pixel && !face.has(place + beside)) {
				pixels.set(place + beside, { ...pixel, isDark: true });
			}
		}
	}
};

interface Box {
	readonly left: number;
	readonly top: number;
	readonly right: number;
	readonly bottom: number;
}

/** A round body, whose lowest two rows lie in the shade. */
const drawBody = (
	{ put }: Sheet,
	{ left, top, right, bottom }: Box,
	radius: number,
	ink: (along: number, down: number, x: number) => Ink,
) => {
	for (let y = top; y <= bottom; y += 1) {
		for (let x = left; x <= right; x += 1) {
			const across = Math.max(left + radius - x, 0, x - right + radius);
			const down = Math.max(top + radius - y, 0, y - bottom + radius);
			if (across ** 2 + down ** 2 <= radius ** 2 + 0.6) {
				put(x, y, ink((x - left) / (right - left), (y - top) / (bottom - top), x), y >= bottom - 1);
			}
		}
	}
};

const TAIL_LENGTH = 14;
/** A tail along a line. `at` says where it is, from its root to its tip. */
const drawTail = (
	{ put }: Sheet,
	fur: Fur,
	at: (along: number) => readonly [x: number, y: number],
) => {
	for (let step = 0; step < TAIL_LENGTH; step += 1) {
		const along = step / (TAIL_LENGTH - 1);
		const [x, y] = at(along);
		for (const beside of fur.isFluffy ? [-1, 0, 1, 2] : [0, 1]) {
			put(x + beside, y, fur.tail(along));
		}
	}
};

/** On all fours: it walks, or it flies with its legs stretched out. */
const onFeet = (on: Sheet, fur: Fur, look: Look) => {
	const turn = look.stride * Math.PI * 2;
	const isUp = look.pose === "leap";
	const lift = isUp ? -3 : Math.abs(Math.sin(turn)) > 0.7 ? -1 : 0;
	drawTail(on, fur, (along) =>
		isUp
			? [12 + along * 12, -9 + lift - along * 3]
			: [
					12 + fur.weight + Math.sin(along * 1.7) * 4.6,
					-9 + lift - along * 11 + Math.sin(turn + along * 2.4) * along * 0.6,
				],
	);
	const leg = (x: number, phase: number, isFar: boolean) => {
		const reach = isUp ? (x < 0 ? -5 : 5) : Math.sin(turn + phase) * 2;
		const foot = isUp ? -3 : Math.cos(turn + phase) > 0.35 ? -2 : -1;
		for (let y = -5; y <= foot; y += 1) {
			for (const beside of [0, 1]) {
				const ink = y >= foot - 1 ? fur.paw : fur.leg;
				on.put(x + beside + (reach * (y + 5)) / 4, y, ink, isFar);
			}
		}
	};
	leg(-6, Math.PI, true);
	leg(9 + fur.weight, 0, true);
	const box = { left: -9, top: -13 - fur.weight + lift, right: 13 + fur.weight, bottom: -4 + lift };
	drawBody(on, box, 4, fur.coat);
	leg(-4, 0, false);
	leg(11 + fur.weight, Math.PI, false);
	drawFace(on, look, -18, -20 - fur.weight + lift);
};

const sitting = (on: Sheet, fur: Fur, look: Look) => {
	drawTail(on, fur, (along) => [
		6 + Math.sin(along * 2.6) * 5.5 + Math.round(look.sway * along ** 2 * 1.3),
		-2 - along * 9,
	]);
	const isAway = look.pose === "turned";
	drawBody(
		on,
		{ left: -7 - fur.weight, top: -13, right: 7 + fur.weight, bottom: -1 },
		5,
		(along, down, x) =>
			!isAway && Math.abs(x + 0.5) < 5 && down < 0.95 ? fur.chest : fur.coat(along, down, x),
	);
	if (isAway) {
		// The back of its head: no face, only ears and fur.
		drawFace(on, { ...look, eyes: 0 }, -7, -22);
		for (let y = -19; y <= -11; y += 1) {
			for (let x = -7; x <= 7; x += 1) {
				if (on.pixels.has(keyOf(x, y))) {
					on.put(x, y, fur.coat((x + 7) / 14, (y + 19) / 16, x), y > -13);
				}
			}
		}
		return;
	}
	for (let y = -6; y <= -1; y += 1) {
		for (const x of [-1, 0]) {
			on.put(x, y, y > -3 ? fur.paw : fur.chest, true);
		}
	}
	for (const x of [-5, -4, -3, -2, 1, 2, 3, 4]) {
		on.put(x, -1, fur.paw);
		on.put(x, -2, fur.paw);
	}
	drawFace(on, look, -7, -22);
};

const lying = (on: Sheet, fur: Fur, look: Look) => {
	const back = -10 - fur.weight - (look.isFull ? 1 : 0);
	const end = 14 + fur.weight;
	drawBody(on, { left: -10, top: back, right: end, bottom: -1 }, 5, fur.coat);
	// The tail lies around it, and its tip moves now and then.
	for (let x = 1; x <= end + 1; x += 1) {
		for (const y of fur.isFluffy ? [-3, -2, -1] : [-2, -1]) {
			on.put(x, y, fur.tail((end + 1 - x) / end));
		}
	}
	on.put(0, look.sway > 0.8 ? -3 : -2, fur.tail(1));
	for (const x of [-14, -13, -12, -8, -7, -6]) {
		on.put(x, -1, fur.paw);
	}
	drawFace(on, look, -17, look.pose === "sleep" ? -12 : -14);
};

/** Low at the front and high at the back, just before it jumps. */
const crouching = (on: Sheet, fur: Fur, look: Look) => {
	const side = Math.round(look.sway);
	drawTail(on, fur, (along) => [13 + side + along * 7, -8 - along * 2 - side * along * 2]);
	drawBody(
		on,
		{ left: 1 + side, top: -13, right: 14 + fur.weight + side, bottom: -1 },
		5,
		(along, down, x) => fur.coat(0.5 + along / 2, down, x),
	);
	drawBody(on, { left: -10, top: -8, right: 6, bottom: -1 }, 3, (along, down, x) =>
		fur.coat(along / 2, down, x),
	);
	for (const x of [-15, -14, -13, -8, -7, -6, 9, 10, 11]) {
		on.put(x, -1, fur.paw);
	}
	drawFace(on, look, -18, -12);
};

/** From a hand, a cat hangs down, and becomes longer than anyone would think. */
const hanging = (on: Sheet, fur: Fur, look: Look) => {
	const length = 13 + Math.round(look.stretch);
	drawTail(on, fur, (along) => [5 + Math.sin(along * 3 + look.sway) * 2, -6 + along * 7]);
	for (const x of [-5, 3]) {
		for (let y = -5; y <= -1; y += 1) {
			for (const beside of [0, 1, 2]) {
				on.put(x + beside + look.sway * ((y + 5) / 4), y, y > -3 ? fur.paw : fur.leg);
			}
		}
	}
	drawBody(on, { left: -6, top: -4 - length, right: 6, bottom: -4 }, 4, (along, down, x) =>
		Math.abs(x) < 4 ? fur.chest : fur.coat(down, along / 2, x),
	);
	for (const x of [-7, 5]) {
		for (let y = 0; y < 5; y += 1) {
			for (const beside of [0, 1, 2]) {
				on.put(x + beside, y - length, y > 2 ? fur.paw : fur.leg, y === 0);
			}
		}
	}
	drawFace(on, look, -7, -14 - length);
};

/** On its back, with all four paws in the air. */
const rolled = (on: Sheet, fur: Fur, look: Look) => {
	drawTail(on, fur, (along) => [13 + along * 7, -3 + Math.sin(along * 3 + look.sway) * 1.6]);
	drawBody(on, { left: -10, top: -9, right: 14 + fur.weight, bottom: -1 }, 4, (along, down, x) =>
		down < 0.6 ? fur.chest : fur.coat(along, 1 - down, x),
	);
	for (const [index, x] of [-4, 0, 8, 12].entries()) {
		const top = index % 2 === (look.sway > 0 ? 0 : 1) ? -13 : -12;
		for (let y = top; y < -8; y += 1) {
			for (const beside of [0, 1]) {
				on.put(x + beside, y, y < top + 2 ? fur.paw : fur.leg, index % 2 === 1);
			}
		}
	}
	drawFace(on, look, -18, -12);
};

const POSES: Readonly<Record<Pose, (on: Sheet, fur: Fur, look: Look) => void>> = {
	walk: onFeet,
	leap: onFeet,
	sit: sitting,
	turned: sitting,
	lie: lying,
	sleep: lying,
	crouch: crouching,
	hang: hanging,
	belly: rolled,
};

/** A cat that looks to the left of the picture, or out of it. */
export const drawCat = (look: Look): readonly Pixel[] => {
	const on = sheet();
	POSES[look.pose](on, FURS[look.coat], look);
	return [...on.pixels.values()];
};

/** Only its face, from its upper left corner. */
export const drawHead = (coat: Coat, eyes: Look["eyes"] = 0): readonly Pixel[] => {
	const on = sheet();
	drawFace(on, { ...CALM, coat, eyes, pose: "sit" }, 0, 0);
	return [...on.pixels.values()];
};
