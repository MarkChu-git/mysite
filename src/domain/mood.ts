/**
 * What a cat has in mind, as a pure state machine.
 *
 * The light can move, a visitor can stroke a cat, tease it or pick it up, all at once and in any
 * order. The cats keep to this machine, and `formal/mood.tla.ts` checks every order.
 */

export type Mood = "rest" | "notice" | "go" | "stalk" | "leap" | "held" | "fall";

/** What is true about a cat now. */
export interface Facts {
	/** A hand has picked it up. */
	readonly isHeld: boolean;
	/** Its paws are off the ground. */
	readonly isUp: boolean;
	/** It is where it wants to be. */
	readonly isThere: boolean;
	readonly isStroked: boolean;
	/** Something near it moves like a mouse. */
	readonly seesPrey: boolean;
	/** It has done what it does now for as long as it takes. */
	readonly isDone: boolean;
}

export const think = (mood: Mood, facts: Facts): Mood => {
	if (facts.isHeld) {
		return "held";
	}
	switch (mood) {
		case "held": {
			return "fall";
		}
		case "fall":
		case "leap": {
			return facts.isUp ? mood : "rest";
		}
		case "stalk": {
			return facts.isStroked ? "rest" : facts.isDone ? "leap" : mood;
		}
		default: {
			if (facts.isStroked) {
				return "rest";
			}
			if (facts.seesPrey) {
				return "stalk";
			}
			if (facts.isThere) {
				return "rest";
			}
			return mood === "rest" ? "notice" : mood === "notice" && facts.isDone ? "go" : mood;
		}
	}
};
