/**
 * The life of a canvas, checked with the code the page runs.
 *
 * Starting graphics takes time. Meanwhile the visitor can scroll, hide the page, ask for calm,
 * leave, or lose the graphics device, in any order. This model tries every order.
 */
import { FIRST, isMoving, isWanted, next, type Canvas } from "../src/scene/lifecycle.ts";

let canvas: Canvas = FIRST;
/** `use-canvas.ts` has called `start` and waits for its promise. */
let isPending = false;
/** Graphics resources that exist. */
let held: 0 | 1 | 2 = 0;

export const begin = () => {
	if (canvas.phase !== "waiting" || !canvas.onScreen) {
		return;
	}
	canvas = next(canvas, { type: "start" });
	isPending = true;
};

/** @fair */
export const finish = (works: boolean) => {
	if (!isPending) {
		return;
	}
	isPending = false;
	if (!works) {
		canvas = next(canvas, { type: "failed" });
		return;
	}
	held = held === 0 ? 1 : 2;
	if (isWanted(canvas)) {
		canvas = next(canvas, { type: "started" });
	} else {
		held = held === 2 ? 1 : 0;
	}
};

export const loseDevice = () => {
	if (!isPending && held === 0) {
		return;
	}
	canvas = next(canvas, { type: "lost" });
	if (!isPending) {
		held = 0;
	}
};

export const leave = () => {
	canvas = next(canvas, { type: "leave" });
	if (!isPending) {
		held = 0;
	}
};

export const scroll = (on: boolean) => {
	canvas = next(canvas, { type: "screen", on });
};

export const showPage = (shown: boolean) => {
	canvas = next(canvas, { type: "page", shown });
};

export const askForCalm = (calm: boolean) => {
	canvas = next(canvas, { type: "motion", calm });
};

/** GRAIN-14: there is never more than one set of resources, and never one without an owner. */
export const nothingLeaks = () => held === (canvas.phase === "live" ? 1 : 0);

/** GRAIN-12, GRAIN-13: frames are drawn only when somebody can see them and wants them. */
export const movesOnlyWhenSeen = () =>
	!isMoving(canvas) || (held === 1 && canvas.onScreen && canvas.pageShown && !canvas.calm);

/** It also does move when nothing stands in the way. */
export const movesWhenItCan = () =>
	canvas.phase !== "live" ||
	!canvas.onScreen ||
	!canvas.pageShown ||
	canvas.calm ||
	isMoving(canvas);

/** @always */
export const goneIsForever = (before: { canvas: Canvas }) =>
	before.canvas.phase !== "gone" || canvas.phase === "gone";

/**
 * GRAIN-11: a lost device is not used again.
 *
 * @always
 */
export const failedStaysFailed = (before: { canvas: Canvas }) =>
	before.canvas.phase !== "failed" || canvas.phase === "failed" || canvas.phase === "gone";

// oxlint-disable-next-line no-unused-vars -- the tag below names it
const isSettled = () => canvas.phase !== "starting";

/**
 * Starting always ends, one way or the other.
 *
 * @leadsTo isSettled
 */
export const isStarting = () => canvas.phase === "starting";
