/**
 * Two cats, one box and one hand, checked with the code the page runs.
 *
 * The visitor carries the box and the cats about, and moves the light, in any order and in the
 * middle of anything. What a place is does not matter here, only who is at the box and who is where
 * they want to be.
 */
import { arrive, isInBox, leave, offer, type Claim } from "../src/domain/box.ts";
import { think, type Mood } from "../src/domain/mood.ts";

type Name = "tuxedo" | "ragdoll";
type Place = "box" | "light" | "elsewhere";

interface One {
	readonly mood: Mood;
	readonly at: Place;
}
const AT_HOME: One = { mood: "rest", at: "light" };

let claim: Claim = { cat: undefined, isTaken: false };
let tuxedo: One = AT_HOME;
let ragdoll: One = AT_HOME;
let holds: Name | "box" | "nothing" = "nothing";
/** The visitor has left, and nobody disturbs the cats any more. */
let isAlone = false;
/** Whether a cat has ever come to the box in another way than on its own paws. */
let hasJumped = false;

const get = (name: Name): One => (name === "tuxedo" ? tuxedo : ragdoll);
const set = (name: Name, one: One) => {
	if (name === "tuxedo") {
		tuxedo = one;
	} else {
		ragdoll = one;
	}
};
const aimOf = (name: Name): Place => (claim.cat === name ? "box" : "light");

export const grab = (thing: Name | "box") => {
	if (isAlone || holds !== "nothing") {
		return;
	}
	holds = thing;
	claim = leave(claim, thing);
};

/** Whichever cat is closest. */
export const drop = (closest: Name) => {
	if (holds === "box") {
		claim = offer(claim, closest);
	}
	holds = "nothing";
};

/** Whoever is in the box comes along. The others are not there any more. */
export const carryBox = () => {
	if (holds !== "box") {
		return;
	}
	if (tuxedo.at === "box" && !isInBox(claim, "tuxedo")) {
		tuxedo = { ...tuxedo, at: "elsewhere" };
	}
	if (ragdoll.at === "box" && !isInBox(claim, "ragdoll")) {
		ragdoll = { ...ragdoll, at: "elsewhere" };
	}
};

export const moveLight = () => {
	if (isAlone) {
		return;
	}
	if (tuxedo.at === "light") {
		tuxedo = { ...tuxedo, at: "elsewhere" };
	}
	if (ragdoll.at === "light") {
		ragdoll = { ...ragdoll, at: "elsewhere" };
	}
};

export const goAway = (closest: Name) => {
	drop(closest);
	isAlone = true;
};

/**
 * One moment in the life of a cat, as `live` and `enter` in `clowder.ts` have it. At the end of a
 * mood it has waited for long enough, is back on the ground, or has got to where it was going.
 */
const live = (name: Name, isEnd: boolean, isStroked: boolean, seesPrey: boolean) => {
	const one = get(name);
	const from = isEnd && one.mood === "go" ? aimOf(name) : one.at;
	const mood = think(one.mood, {
		isHeld: holds === name,
		isUp: !isEnd,
		isThere: from === aimOf(name) || isInBox(claim, name),
		isStroked,
		// The owner of the box has better things to do.
		seesPrey: seesPrey && claim.cat !== name,
		isDone: isEnd,
	});
	const isOff = mood === "held" || mood === "leap";
	const at: Place = isOff ? "elsewhere" : mood === "rest" && isInBox(claim, name) ? "box" : from;
	if (at === "box" && from !== "box") {
		hasJumped = true;
	}
	set(name, { mood, at });
	if (mood === "rest" && at === "box") {
		claim = arrive(claim, name);
	}
};

export const stroke = (name: Name) => {
	if (!isAlone) {
		live(name, false, true, false);
	}
};
/** Only one of the two hunts, as in `clowder.ts`. */
export const tease = () => {
	if (!isAlone) {
		live("tuxedo", false, false, true);
	}
};
export const wait = (name: Name) => {
	live(name, false, false, false);
};
/** @fair */
export const goOnTuxedo = () => {
	live("tuxedo", true, false, false);
};
/** @fair */
export const goOnRagdoll = () => {
	live("ragdoll", true, false, false);
};

/** CAT-09: a cat walks to its box. It is never suddenly there. */
export const nobodyJumps = () => !hasJumped;

/** Whoever is in the box is where the box is. */
export const inTheBoxIsAtTheBox = () =>
	!claim.isTaken ||
	(claim.cat === "tuxedo" && tuxedo.at === "box") ||
	(claim.cat === "ragdoll" && ragdoll.at === "box");

/** CAT-06: a cat in the hand has given up its box. */
export const heldHasNoBox = () => holds === "nothing" || claim.cat !== holds;

// oxlint-disable-next-line no-unused-vars -- the tag below names it
const isSettled = () =>
	claim.isTaken &&
	tuxedo.mood === "rest" &&
	ragdoll.mood === "rest" &&
	tuxedo.at === aimOf("tuxedo") &&
	ragdoll.at === aimOf("ragdoll");

/**
 * CAT-03, CAT-09: once the visitor has left, the box has its cat and the other one is in the light.
 *
 * @leadsTo isSettled
 */
export const isLeftWithBox = () => isAlone && claim.cat !== undefined;
