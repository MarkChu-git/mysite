/** Every order the three pieces of glass can stand in, checked with the code the page runs. */
import { GLASSES, move, nudge, type Glass, type Order } from "../src/domain/glass.ts";

let order: Order = GLASSES;
/** Whether the last piece ended where it was sent, or stayed because there is no such place. */
let isWhereSent = true;
/** Whether the last touch moved the piece. */
let hasMoved = true;

/** STAGE-12 */
export const send = (glass: Glass, by: -2 | -1 | 1 | 2) => {
	const from = order.indexOf(glass);
	const next = move(order, glass, by);
	const isPossible = from + by >= 0 && from + by < GLASSES.length;
	isWhereSent = next.indexOf(glass) === (isPossible ? from + by : from);
	order = next;
};

/** STAGE-11 */
export const touch = (glass: Glass) => {
	const next = nudge(order, glass);
	hasMoved = next.indexOf(glass) !== order.indexOf(glass);
	order = next;
};

/** Every piece is on the table, once. */
export const keepsEveryGlass = () =>
	order.length === GLASSES.length && GLASSES.every((glass) => order.includes(glass));

export const goesWhereItIsSent = () => isWhereSent;

/** A touch is never without an effect, wherever the piece stands. */
export const movesWhenTouched = () => hasMoved;
