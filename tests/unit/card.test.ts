import { readFileSync } from "node:fs";

import { describe, expect, it } from "vite-plus/test";

/** All that is printed on the student card. */
const source = readFileSync("scripts/render-card.ts", "utf8");
const printed = [...source.matchAll(/<(?:b|span|h1|h2|p)>([^<]*)</gu)].map(([, text]) => text);

describe("the student card", () => {
	it("SUM-08 says who and where, and nothing that a real card would prove", () => {
		expect(printed).toStrictEqual([
			"Hanyang",
			"Chu",
			"Computer science",
			"If you find this,",
			"say hello.",
			"hello@mail.markchu.work",
		]);
		// The number of a card, or a date.
		expect(source).not.toMatch(/\d{7,}|\d{2}\/\d{2}\/\d{4}/u);
	});
});
