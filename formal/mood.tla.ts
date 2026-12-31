/**
 * What goes on in the head of a cat, checked with the code the page runs.
 *
 * The light moves, and a visitor strokes, teases, lifts and drops the cat, in any order and in the
 * middle of anything. This model tries every order.
 */
import { think, type Mood } from "../src/domain/mood.ts";

let mood: Mood = "rest";
let isHeld = false;
/** Its paws are off the ground. */
let isUp = false;
/** It is where it wants to be. */
let isThere = true;
let isStroked = false;
let seesPrey = false;
let isDone = false;
/** The visitor has left, and nobody disturbs the cat any more. */
let isAlone = false;
/** Whether the last step kept to what the hand did. */
let obeysHand = true;

export const lift = () => {
	if (!isAlone) {
		isHeld = true;
	}
};

export const letGo = () => {
	isHeld = false;
};

export const moveLight = () => {
	if (!isAlone) {
		isThere = false;
	}
};

export const stroke = (goesOn: boolean) => {
	if (!isAlone) {
		isStroked = goesOn;
	}
};

export const tease = (goesOn: boolean) => {
	if (!isAlone) {
		seesPrey = goesOn;
	}
};

export const goAway = () => {
	isAlone = true;
	isHeld = false;
	isStroked = false;
	seesPrey = false;
};

/** @fair */
export const step = () => {
	const next = think(mood, { isHeld, isUp, isThere, isStroked, seesPrey, isDone });
	obeysHand = (next === "held") === isHeld;
	if (next !== mood) {
		isDone = false;
	}
	if (next === "held" || (next === "leap" && mood !== "leap")) {
		isUp = true;
		// Wherever it comes down, it is somewhere else.
		isThere = false;
	}
	mood = next;
};

/** @fair */
export const takeTime = () => {
	isDone = true;
};

/** @fair */
export const comeDown = () => {
	if (mood === "leap" || mood === "fall") {
		isUp = false;
	}
};

/** @fair */
export const arrive = () => {
	if (mood === "go") {
		isThere = true;
	}
};

/** CAT-06: a cat in the hand hangs there whatever it was doing, and no cat hangs without a hand. */
export const hangsFromTheHand = () => obeysHand;

/** No cat walks, sits or sleeps in the air. */
export const neverWalksOnAir = () => !isUp || mood === "held" || mood === "fall" || mood === "leap";

// oxlint-disable-next-line no-unused-vars -- the tag below names it
const isHome = () => mood === "rest" && isThere;

/**
 * CAT-03: whatever a visitor has done, every cat ends up in the light.
 *
 * @leadsTo isHome
 */
export const isLeft = () => isAlone;
