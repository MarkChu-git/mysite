import { describe, expect, it } from "vite-plus/test";

import en from "../../messages/en.json" with { type: "json" };
import zh from "../../messages/zh.json" with { type: "json" };

const placeholders = (text: unknown) =>
	JSON.stringify(text)
		.match(/\{\w+\}/gu)
		?.toSorted() ?? [];
/** Where the format comes from, and the way back to the other language. */
const SHARED = new Set(["$schema", "other_language"]);

describe("SHELL-02 the two languages", () => {
	it("say the same things", () => {
		expect(Object.keys(zh)).toStrictEqual(Object.keys(en));
	});

	it("leave nothing empty", () => {
		for (const [key, text] of [...Object.entries(en), ...Object.entries(zh)]) {
			expect(JSON.stringify(text).replaceAll(/["\s]/gu, ""), key).not.toBe("");
		}
	});

	it("use the same values", () => {
		const other: Readonly<Record<string, unknown>> = zh;
		for (const [key, text] of Object.entries(en)) {
			expect([...new Set(placeholders(other[key]))], key).toStrictEqual([
				...new Set(placeholders(text)),
			]);
		}
	});

	it("end no title with a full stop", () => {
		const titles = [...Object.entries(en), ...Object.entries(zh)].filter(([key]) =>
			key.endsWith("_title"),
		);
		expect(titles.length).toBeGreaterThan(10);
		for (const [key, text] of titles) {
			expect(text, key).not.toMatch(/[.。]$/u);
		}
	});

	it("are translated", () => {
		const other: Readonly<Record<string, unknown>> = zh;
		const same = Object.entries(en)
			.filter(
				([key, text]) => !SHARED.has(key) && JSON.stringify(other[key]) === JSON.stringify(text),
			)
			.map(([key]) => key);
		expect(same).toStrictEqual([]);
		for (const [key, text] of Object.entries(zh)) {
			if (!SHARED.has(key)) {
				expect(JSON.stringify(text), key).toMatch(/\p{Script=Han}/u);
			}
		}
	});
});

/** Words for those who build such things. A visitor should not need them. */
const JARGON =
	/\b(?:api|cli|mcp|webdav|webgpu|repo\w*|commit\w*|contributions?|pipeline|grep|sort|head|nm|wavelengths?|tools?|assistants?|github)\b|命令|管道|波长|协议|仓库|提交|贡献|接口|纳米|助手|工具/iu;

describe("SUM-02 the words of the page", () => {
	it.each([
		["en", en],
		["zh", zh],
	] as const)("are plain in %s", (_, messages) => {
		const jargon = Object.entries(messages)
			.filter(([key, text]) => key !== "$schema" && JARGON.test(JSON.stringify(text)))
			.map(([key]) => key);
		expect(jargon).toStrictEqual([]);
	});
});
