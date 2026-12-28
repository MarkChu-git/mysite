import { describe, expect, it } from "vite-plus/test";

import { differences, editsOf, fits, isEdits, merge, problemsIn } from "#/domain/content-rules.ts";
import {
	arrange,
	fill,
	partsOf,
	type Content,
	type Edits,
	type Project,
} from "#/domain/content.ts";

const project = (id: string, more: Partial<Project> = {}): Project => ({
	id,
	name: id,
	href: `https://site.test/${id}`,
	about: { en: `About ${id}`, zh: `说说 ${id}` },
	isShown: true,
	...more,
});
const texts = (say: (key: string) => string) => ({
	page_title: say("title"),
	page_description: say("description"),
	summary: `${say("hi")} {#mark}markOS{/mark}, {#days}${say("days")}{/days}`,
	mark_note: say("note"),
	projects_title: say("projects"),
	grains_title: say("grains"),
	grains_detail: `${say("detail")} {total} {date}`,
	grains_source: say("source"),
	light_title: say("light"),
	contact_title: say("contact"),
});
const BASE: Content = {
	texts: { en: texts((key) => `The ${key}`), zh: texts((key) => `中文 ${key}`) },
	links: {
		blog: "https://blog.site.test",
		github: "https://github.com/me",
		linkedin: "https://www.linkedin.com/in/me",
		email: "me@site.test",
	},
	projects: [project("one"), project("two"), project("three")],
};

const NEW = project("new-1");
const ids = (projects: readonly Project[]) => projects.map(({ id }) => id);

describe("ADMIN-31 only what was changed is written down", () => {
	it("nothing at all for nothing", () => {
		expect(editsOf(BASE, BASE)).toStrictEqual({});
		expect(merge(BASE, {})).toStrictEqual(BASE);
		// Neither is a space that nobody sees.
		const spaced = merge(BASE, { texts: { en: { light_title: "The light " } } });
		expect(editsOf(BASE, spaced)).toStrictEqual({});
		expect(differences(BASE, spaced)).toStrictEqual([]);
	});

	it.each<[string, Edits, readonly string[]]>([
		["a text", { texts: { zh: { light_title: "挑个颜色" } } }, ["texts.zh.light_title"]],
		["a link", { links: { email: "you@site.test" } }, ["links.email"]],
		[
			"parts of a project",
			{ projects: [{ id: "two", name: "Two!", isShown: false, about: { zh: "第二个" } }] },
			["projects.two"],
		],
		[
			"only words about it",
			{ projects: [{ id: "one", about: { en: "First" } }] },
			["projects.one"],
		],
		["a new project", { added: [NEW] }, ["projects.new-1", "order"]],
		["another order", { order: ["three", "one", "two"] }, ["order"]],
	])("%s", (_, edits, fields) => {
		const content = merge(BASE, edits);
		expect(editsOf(BASE, content)).toStrictEqual(edits);
		expect(new Set(differences(BASE, content))).toStrictEqual(new Set(fields));
		expect(isEdits(structuredClone(edits))).toBe(true);
		expect(fits(BASE, edits)).toBe(true);
	});

	it("and everything else still comes from the repository", () => {
		const edits: Edits = {
			texts: { en: { light_title: "Mine" } },
			projects: [
				{ id: "one", name: "Mine" },
				{ id: "gone", name: "Of a project that is gone" },
			],
			order: ["two", "one", "gone", "three"],
		};
		const later: Content = {
			...BASE,
			texts: { ...BASE.texts, en: { ...BASE.texts.en, contact_title: "Later" } },
			projects: [project("latest"), project("one", { href: "https://later.test" }), project("two")],
		};
		const content = merge(later, edits);
		expect(content.texts.en.contact_title).toBe("Later");
		expect(content.texts.en.light_title).toBe("Mine");
		// A project that the owner has not placed yet comes first.
		expect(ids(content.projects)).toStrictEqual(["latest", "two", "one"]);
		expect(content.projects.at(-1)).toMatchObject({ name: "Mine", href: "https://later.test" });
	});

	it("new projects come first until they are placed", () => {
		expect(ids(arrange(BASE.projects, { added: [NEW] }))).toStrictEqual([
			"new-1",
			"one",
			"two",
			"three",
		]);
	});
});

const withText = (text: string, key = "summary", language = "en"): Content =>
	merge(BASE, { texts: { [language]: { [key]: text } } });
const reasons = (content: Content) =>
	problemsIn(content, BASE).map(({ path, reason, detail }) => [path, reason, detail]);

describe("ADMIN-30 the rules of the texts", () => {
	it("are kept by what is there", () => {
		expect(problemsIn(BASE, BASE)).toStrictEqual([]);
	});

	it.each([
		["", "empty", undefined],
		[" \u00A0", "empty", undefined],
		["{#mark}a{/mark} {#days}b{/days}\nc", "line", undefined],
		["{#mark}a{/mark} {#days}b{/days}\uD83D", "line", undefined],
		[`{#mark}a{/mark} {#days}b{/days}${"c".repeat(700)}`, "long", "700"],
		["{#mark}a{/mark} {#days}b{/days} {", "brace", undefined],
		["{#mark}a{/mark} {#days}b{/days} {#a b}", "brace", undefined],
		["{#mark}a{/mark}", "missing", "{#days}"],
		["{#mark}a{/mark} {#days}b{/days} {#days}c{/days}", "twice", "{#days}"],
		["{#mark}a{/mark} {#days}b{/days} {#script}c{/script}", "unknown", "{#script}"],
		["{#mark}a{/mark} {#days}b{/days} {count}", "unknown", "{count}"],
		["{#mark}a {#days}b{/days}{/mark}", "nested", "{#days}"],
		["{#mark}a{/days} {#days}b{/mark}", "unpaired", "{/days}"],
		["{/mark}a{#mark} {#days}b{/days}", "unpaired", "{/mark}"],
		["{#mark}a{/mark} {#days}b", "unpaired", "{#days}"],
		["{#mark}a{/mark} {#days} {/days}", "hollow", "{#days}"],
	])("%j is %s", (text, reason, detail) => {
		expect(reasons(withText(text))).toStrictEqual([["texts.en.summary", reason, detail]]);
	});

	it("let the marks stand in any order, and HTML be plain text", () => {
		expect(reasons(withText("<b>{#days}b{/days}</b> & {#mark}a{/mark}."))).toStrictEqual([]);
	});

	it.each(["{total} things", "{total} things on {date} {date}", "{totals} {date} {total}"])(
		"keep the places for values: %j",
		(text) => {
			expect(problemsIn(withText(text, "grains_detail"), BASE)).toHaveLength(1);
		},
	);

	it.each(["Say it.", "说。", "Say it. "])("end no title with a full stop: %j", (text) => {
		expect(reasons(withText(text, "contact_title"))).toStrictEqual([
			["texts.en.contact_title", "stop", undefined],
		]);
		expect(reasons(withText(text, "mark_note"))).toStrictEqual([]);
	});

	it("want Chinese in Chinese", () => {
		expect(reasons(withText("Say hello", "contact_title", "zh"))).toStrictEqual([
			["texts.zh.contact_title", "untranslated", undefined],
		]);
	});
});

describe("ADMIN-30 the rules of links and projects", () => {
	it.each([
		"http://site.test",
		"javascript:alert(1)",
		"https://site",
		"https://me:secret@site.test",
		"https://site.test/a b",
		'https://site.test/"',
		"https://[site.test",
		`https://site.test/${"a".repeat(300)}`,
		"site.test",
		"",
	])("no address: %j", (address) => {
		expect(reasons(merge(BASE, { links: { blog: address } }))).toStrictEqual([
			["links.blog", "address", undefined],
		]);
	});

	it.each([
		"me",
		"me@site",
		"me@@site.test",
		"a b@site.test",
		"me@site.test?bcc=you@site.test",
		"",
	])("no email: %j", (email) => {
		expect(reasons(merge(BASE, { links: { email } }))).toStrictEqual([
			["links.email", "email", undefined],
		]);
	});

	it("say where in a project something is wrong", () => {
		const added = [
			project("new-1", { name: " ", href: "ftp://site.test", about: { en: "{x}", zh: "No" } }),
			project("New-2"),
		];
		expect(reasons(merge(BASE, { added }))).toStrictEqual([
			["projects[0].name", "empty", undefined],
			["projects[0].href", "address", undefined],
			["projects[0].about.en", "unknown", "{x}"],
			["projects[0].about.zh", "untranslated", undefined],
			["projects[1].id", "id", undefined],
		]);
	});

	it("want some projects, not too many, and each of them once", () => {
		const hidden = BASE.projects.map(({ id }) => ({ id, isShown: false }));
		expect(reasons(merge(BASE, { projects: hidden }))).toStrictEqual([
			["projects", "none-shown", undefined],
		]);
		const many = Array.from({ length: 10 }, (_, index) => project(`new-${index}`));
		expect(reasons(merge(BASE, { added: many }))).toStrictEqual([["projects", "many", "12"]]);
		expect(reasons(merge(BASE, { added: [project("one")] }))).toStrictEqual([
			["projects", "id", undefined],
		]);
	});
});

describe("ADMIN-30 what comes from outside", () => {
	it.each<unknown>([
		undefined,
		null,
		[],
		"{}",
		{ other: 1 },
		{ texts: null },
		{ texts: { fr: {} } },
		{ texts: { en: { summary: 1 } } },
		{ texts: { en: { nothing: "a" } } },
		{ texts: { en: { toString: "a" } } },
		JSON.parse('{"__proto__": {}}'),
		{ links: { mastodon: "https://site.test" } },
		{ projects: {} },
		{ projects: [{ name: "No id" }] },
		{ projects: [{ id: "one", isShown: "no" }] },
		{ added: [{ id: "new-1" }] },
		{ added: [{ ...NEW, about: { en: "Only English" } }] },
		{ order: [1] },
	])("is refused in any other form: %j", (value) => {
		expect(isEdits(value)).toBe(false);
	});
});

describe("ADMIN-34 drawing a changed text", () => {
	it("takes it apart like Paraglide does", () => {
		const mark = (type: string, name: string) => ({ type, name, options: {}, attributes: {} });
		expect(partsOf("Hi {#mark}you{/mark}!")).toStrictEqual([
			{ type: "text", value: "Hi " },
			mark("markup-start", "mark"),
			{ type: "text", value: "you" },
			mark("markup-end", "mark"),
			{ type: "text", value: "!" },
		]);
	});

	it("puts values in their places, and nothing from elsewhere", () => {
		expect(fill("{count} on {date}, {toString}", { count: 3, date: "{count}" })).toBe(
			"3 on {count}, {toString}",
		);
	});
});
