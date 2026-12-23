import { describe, expect, it } from "vite-plus/test";

import { linesOf } from "#/domain/sheet.ts";

describe("the page that is drawn for a post", () => {
	it("is the same each time, and another one for another title", () => {
		expect(linesOf("Newest")).toStrictEqual(linesOf("Newest"));
		expect(linesOf("Newest")).not.toStrictEqual(linesOf("Oldest"));
		expect(linesOf("光")).not.toStrictEqual(linesOf("影"));
	});

	it("fits the paper, and ends with a short line", () => {
		for (const title of ["", "a", "Newest", "一篇很长很长的文章", "👩‍🚀"]) {
			const lines = linesOf(title);
			expect(lines).toHaveLength(9);
			for (const line of lines.slice(0, -1)) {
				expect(line).toBeGreaterThanOrEqual(0.42);
				expect(line).toBeLessThanOrEqual(1);
			}
			expect(lines.at(-1)).toBeGreaterThan(0.16);
			expect(lines.at(-1)).toBeLessThan(0.42);
		}
	});

	it("differs from line to line", () => {
		expect(new Set(linesOf("Newest")).size).toBe(9);
	});
});
