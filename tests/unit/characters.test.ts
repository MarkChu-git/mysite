import { readFileSync } from "node:fs";

import { describe, expect, it } from "vite-plus/test";

import zh from "../../messages/zh.json" with { type: "json" };
import { chineseIn, covers } from "../../scripts/lib/characters.ts";

describe("Chinese characters", () => {
	it("are found once each, with the marks set among them", () => {
		expect(chineseIn("你好，Mark。你好！")).toStrictEqual(["。", "你", "好", "！", "，"]);
		expect(chineseIn("Mark Chu, 1,271")).toStrictEqual([]);
	});

	it("are looked up in single codes and in spans of codes", () => {
		expect(covers("U+4e00", "\u4E00")).toBe(true);
		expect(covers("U+4e00", "\u4E01")).toBe(false);
		for (const [character, isThere] of [
			["\u4E08", false],
			["\u4E09", true],
			["\u4E0A", true],
			["\u4E0B", true],
			["\u4E0C", false],
		] as const) {
			expect(covers("U+3002, u+4e09-4e0b", character), character).toBe(isThere);
		}
	});

	it("SHELL-03 all have a shape in the font that the page loads", () => {
		const css = readFileSync("src/fonts/source-han-sans.css", "utf8");
		const range = /unicode-range: ([^;]+);/u.exec(css)?.[1] ?? "";
		const said = chineseIn(JSON.stringify(zh));
		expect(said.length).toBeGreaterThan(100);
		expect(said.filter((character) => !covers(range, character))).toStrictEqual([]);
	});
});
