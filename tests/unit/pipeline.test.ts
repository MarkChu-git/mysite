import { describe, expect, it } from "vite-plus/test";

import { PROJECTS } from "#/content/projects.ts";
import {
	COMMANDS,
	DEFAULT_PIPELINE,
	HEAD_MAX,
	decode,
	encode,
	grep,
	head,
	isDefault,
	move,
	reorder,
	run,
	sort,
	stages,
	type Item,
	type Pipeline,
} from "#/domain/pipeline.ts";

const item = (id: string, updated: string, ...topics: Item["topics"]): Item => ({
	id,
	updated,
	topics,
});
const ITEMS = [
	item("a", "2026-01-01", "web"),
	item("b", "2026-03-01", "ai"),
	item("c", "2026-02-01", "ai", "study"),
	item("d", "2026-03-01", "infra"),
];
const ids = (items: readonly Item[]) => items.map(({ id }) => id).join("");

describe("commands", () => {
	it("PIPE-01 grep keeps the items with the topic, in order", () => {
		expect(ids(grep(ITEMS, "ai"))).toBe("bc");
		expect(ids(grep(ITEMS, "study"))).toBe("c");
		expect(ids(grep(ITEMS, "all"))).toBe("abcd");
	});

	it("PIPE-02 sort puts the newest first, and equal days in order of name", () => {
		expect(ids(sort(ITEMS.toReversed(), "recent"))).toBe("bdca");
	});

	it("PIPE-02 sort by name ignores dates, and leaves its input alone", () => {
		const input = ITEMS.toReversed();
		expect(ids(sort(input, "name"))).toBe("abcd");
		expect(ids(input)).toBe("dcba");
	});

	it("PIPE-02 sort keeps items that are equal in every way", () => {
		expect(ids(sort([ITEMS[0]!, ITEMS[0]!], "name"))).toBe("aa");
	});

	it("PIPE-03 head keeps the first items, or all of them when there are fewer", () => {
		expect(ids(head(ITEMS, 2))).toBe("ab");
		expect(ids(head(ITEMS, HEAD_MAX))).toBe("abcd");
	});
});

describe("order", () => {
	const settings: Pipeline = {
		order: ["grep", "sort", "head"],
		grep: "ai",
		sort: "recent",
		head: 1,
	};

	it("PIPE-04 decides the result", () => {
		expect(ids(run(ITEMS, settings))).toBe("b");
		expect(ids(run(ITEMS, { ...settings, order: ["head", "grep", "sort"] }))).toBe("");
		expect(ids(run(ITEMS, { ...settings, head: 3, order: ["head", "sort", "grep"] }))).toBe("bc");
	});

	it("PIPE-04 shows what is left after each command", () => {
		expect(stages(ITEMS, settings).map(ids)).toStrictEqual(["bc", "bc", "b"]);
		expect(stages(ITEMS, { ...settings, order: ["sort", "head", "grep"] }).map(ids)).toStrictEqual([
			"bdca",
			"b",
			"b",
		]);
	});

	it("moves a command, and stops at both ends", () => {
		expect(move(DEFAULT_PIPELINE, "grep", 1).order).toStrictEqual(["sort", "grep", "head"]);
		expect(move(DEFAULT_PIPELINE, "head", -2).order).toStrictEqual(["head", "grep", "sort"]);
		expect(move(DEFAULT_PIPELINE, "grep", 2).order).toStrictEqual(["sort", "head", "grep"]);
		for (const [command, by] of [
			["grep", -1],
			["grep", 0],
			["head", 1],
			["sort", 2],
		] as const) {
			expect(move(DEFAULT_PIPELINE, command, by)).toBe(DEFAULT_PIPELINE);
		}
	});

	it("accepts only an order that uses every command once", () => {
		expect(reorder(DEFAULT_PIPELINE, ["head", "sort", "grep"])).toStrictEqual({
			...DEFAULT_PIPELINE,
			order: ["head", "sort", "grep"],
		});
		expect(reorder(DEFAULT_PIPELINE, ["head", "head", "grep"])).toBe(DEFAULT_PIPELINE);
		expect(reorder(DEFAULT_PIPELINE, ["head", "sort"])).toBe(DEFAULT_PIPELINE);
		expect(reorder(DEFAULT_PIPELINE, [...COMMANDS, "grep"])).toBe(DEFAULT_PIPELINE);
	});
});

describe("address", () => {
	it("PIPE-05 is short and readable", () => {
		expect(encode(DEFAULT_PIPELINE)).toBe("grep.all-sort.recent-head.4");
		expect(decode("head.2-grep.ai-sort.name")).toStrictEqual({
			order: ["head", "grep", "sort"],
			grep: "ai",
			sort: "name",
			head: 2,
		});
	});

	it("PIPE-05 is left out for the default", () => {
		expect(isDefault({ ...DEFAULT_PIPELINE })).toBe(true);
		expect(isDefault({ ...DEFAULT_PIPELINE, head: 5 })).toBe(false);
	});

	it.each([
		["nothing", undefined],
		["a number", 4],
		["a list", ["grep.all-sort.recent-head.2"]],
		["empty text", ""],
		["one command missing", "grep.ai-sort.name"],
		["one command twice", "grep.ai-grep.ai-head.2"],
		["a repeated command after a full set", "grep.ai-sort.name-head.2-head.3"],
		["an unknown command", "grep.ai-sort.name-tail.2"],
		["an extra command", "grep.ai-sort.name-head.2-tail.1"],
		["an unknown topic", "grep.cats-sort.name-head.2"],
		["an unknown key", "grep.ai-sort.size-head.2"],
		["a dot too many", "grep.a.i-sort.name-head.2"],
		["a count with a sign", "grep.ai-sort.name-head.+2"],
		["no argument", "grep-sort.name-head.2"],
		["too few", "grep.ai-sort.name-head.0"],
		["too many", "grep.ai-sort.name-head.9"],
		["two digits", "grep.ai-sort.name-head.04"],
		["not a number", "grep.ai-sort.name-head.x"],
		["an extra argument", "grep.ai-sort.name-head.2.5"],
		["an inherited name", "grep.constructor-sort.name-head.2"],
	])("PIPE-06 gives the default for %s", (_case, text) => {
		expect(decode(text)).toBe(DEFAULT_PIPELINE);
	});

	it("accepts the smallest and the largest count", () => {
		expect(decode("grep.ai-sort.name-head.1").head).toBe(1);
		expect(decode("grep.ai-sort.name-head.8").head).toBe(8);
	});
});

describe("the projects on the page", () => {
	it("have names of their own, a real date and an https address", () => {
		expect(new Set(PROJECTS.map(({ id }) => id)).size).toBe(PROJECTS.length);
		for (const { id, updated, href, topics } of PROJECTS) {
			expect(new Date(updated).toISOString().slice(0, 10), id).toBe(updated);
			expect(href, id).toMatch(/^https:\/\/(github\.com\/MarkChu-git|me\.markchu\.work)/u);
			expect(topics.length, id).toBeGreaterThan(0);
		}
	});

	it("are listed by name, as `ls` does, so that moving head first means something", () => {
		expect(sort(PROJECTS, "name")).toStrictEqual([...PROJECTS]);
		expect(run(PROJECTS, DEFAULT_PIPELINE)).not.toStrictEqual(
			run(PROJECTS, { ...DEFAULT_PIPELINE, order: ["head", "grep", "sort"] }),
		);
	});

	it("can all be shown at once", () => {
		expect(PROJECTS.length).toBeLessThanOrEqual(HEAD_MAX);
	});
});
