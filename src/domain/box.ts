/**
 * Whose the cardboard box is, as a pure state machine.
 *
 * A box in a new place is a new box, so whoever is closest may have it, but has to walk there
 * first. `formal/box.tla.ts` checks it with cats that follow `mood.ts`, in every order.
 */
import type { Coat } from "./cats.ts";

export interface Claim {
	/** Whose it is, and whether that one has got there. */
	readonly cat?: Coat | undefined;
	readonly isTaken: boolean;
}

/** Whoever has the box and is picked up has left it. */
export const leave = (claim: Claim, thing: Coat | "box"): Claim =>
	claim.cat === thing ? { cat: undefined, isTaken: false } : claim;

/** The box has been put down. It stays with the one who has it already. */
export const offer = (claim: Claim, closest: Coat | undefined): Claim =>
	claim.cat === undefined ? { cat: closest, isTaken: false } : claim;

/** Its owner has got there, and from now on goes where the box goes. */
export const arrive = (claim: Claim, coat: Coat): Claim =>
	claim.cat === coat ? { cat: coat, isTaken: true } : claim;

export const isInBox = (claim: Claim, coat: Coat): boolean => claim.isTaken && claim.cat === coat;
