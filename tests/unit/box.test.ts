/** CAT-09: whose the box is. `formal/box.tla.ts` checks every order of these steps. */
import { describe, expect, it } from "vite-plus/test";

import { arrive, isInBox, leave, offer } from "#/domain/box.ts";
import { nearest } from "#/domain/clowder.ts";

const FREE = { cat: undefined, isTaken: false };
const WANTED = { cat: "tuxedo", isTaken: false } as const;
const TAKEN = { cat: "tuxedo", isTaken: true } as const;

describe("CAT-09 the box", () => {
	it("goes to whoever is closest, who has to get there first", () => {
		expect(offer(FREE, "tuxedo")).toStrictEqual(WANTED);
		expect(isInBox(WANTED, "tuxedo")).toBe(false);
		expect(arrive(WANTED, "tuxedo")).toStrictEqual(TAKEN);
		expect(isInBox(TAKEN, "tuxedo")).toBe(true);
	});

	it("stays free when nobody wants company", () => {
		expect(offer(FREE, nearest([], 0))).toStrictEqual(FREE);
	});

	it("stays with the one who has it, or is on the way", () => {
		expect(offer(WANTED, "ginger")).toBe(WANTED);
		expect(offer(TAKEN, "ginger")).toBe(TAKEN);
	});

	it("is not for somebody who only passes by", () => {
		expect(arrive(WANTED, "ginger")).toBe(WANTED);
		expect(isInBox(TAKEN, "ginger")).toBe(false);
	});

	it("is free again once its owner is picked up, and only then", () => {
		expect(leave(TAKEN, "tuxedo")).toStrictEqual(FREE);
		expect(leave(TAKEN, "ginger")).toBe(TAKEN);
		expect(leave(TAKEN, "box")).toBe(TAKEN);
	});
});
