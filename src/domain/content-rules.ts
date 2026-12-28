/** The rules that every change to the texts has to keep. The editor and the server share them. */
import {
	arrange,
	LANGUAGES,
	type Content,
	type Edits,
	type Language,
	type Links,
	type Project,
	type ProjectEdit,
	type TextKey,
	type Texts,
} from "./content.ts";

/** The most characters that each text may have. */
const MOST: Readonly<Record<TextKey, number>> = {
	page_title: 80,
	page_description: 200,
	summary: 700,
	mark_note: 160,
	projects_title: 40,
	grains_title: 60,
	grains_detail: 240,
	grains_source: 240,
	light_title: 60,
	contact_title: 60,
};
export const TEXT_KEYS = Object.keys(MOST) as readonly TextKey[];
export const LINK_KEYS = ["blog", "github", "linkedin", "email"] as const;

const MOST_NAME = 40;
const MOST_ABOUT = 80;
const MOST_ADDRESS = 300;
const MOST_PROJECTS = 12;

type Reason =
	| "empty"
	| "line"
	| "long"
	| "stop"
	| "untranslated"
	| "brace"
	| "missing"
	| "twice"
	| "unknown"
	| "unpaired"
	| "nested"
	| "hollow"
	| "address"
	| "email"
	| "id"
	| "none-shown"
	| "many";

export interface Problem {
	/** The way to the field, such as `texts.en.summary` or `projects[0].name`. */
	readonly path: string;
	readonly reason: Reason;
	/** The mark that is wrong, or the number that is allowed. */
	readonly detail?: string;
}
type Fault = Omit<Problem, "path">;

const MARK = /\{([#/]?)(\w+)\}/gu;

const namesIn = (text: string, kind: "" | "#"): readonly string[] =>
	[...text.matchAll(MARK)].filter((mark) => mark[1] === kind).map((mark) => mark[2] ?? "");

/** Every mark of the original has to be there once, around some words, and none inside another. */
const faultInMarks = (text: string, original: string): Fault | undefined => {
	if (/[{}]/u.test(text.replaceAll(MARK, ""))) {
		return { reason: "brace" };
	}
	for (const kind of ["#", ""] as const) {
		const names = namesIn(text, kind);
		const wanted = new Set(namesIn(original, kind));
		const wrong = (reason: Reason, name: string | undefined): Fault | undefined =>
			name === undefined ? undefined : { reason, detail: `{${kind}${name}}` };
		const fault =
			wrong(
				"unknown",
				names.find((name) => !wanted.has(name)),
			) ??
			wrong(
				"missing",
				[...wanted].find((name) => !names.includes(name)),
			) ??
			wrong(
				"twice",
				names.find((name, index) => names.indexOf(name) !== index),
			);
		if (fault) {
			return fault;
		}
	}
	let open: { readonly name: string; readonly from: number } | undefined;
	for (const { 0: mark, 1: kind, 2: name = "", index } of text.matchAll(MARK)) {
		if (kind === "#") {
			// A button inside a button is something that a browser takes apart.
			if (open) {
				return { reason: "nested", detail: mark };
			}
			open = { name, from: index + mark.length };
		} else if (kind === "/") {
			if (open?.name !== name) {
				return { reason: "unpaired", detail: mark };
			}
			if (text.slice(open.from, index).trim() === "") {
				return { reason: "hollow", detail: `{#${name}}` };
			}
			open = undefined;
		}
	}
	return open ? { reason: "unpaired", detail: `{#${open.name}}` } : undefined;
};

/** What any words have to keep. */
const faultInWords = (text: string, most: number): Fault | undefined => {
	if (text.trim() === "") {
		return { reason: "empty" };
	}
	// Also half of a character, which the server and the browser would write differently.
	if (/[\p{Cc}\p{Cs}\u2028\u2029]/u.test(text)) {
		return { reason: "line" };
	}
	return text.length > most ? { reason: "long", detail: String(most) } : undefined;
};

const faultInLanguage = (text: string, language: Language): Fault | undefined =>
	language === "zh" && !/\p{Script=Han}/u.test(text) ? { reason: "untranslated" } : undefined;

const faultInText = (
	key: TextKey,
	language: Language,
	text: string,
	original: string,
): Fault | undefined =>
	faultInWords(text, MOST[key]) ??
	(key.endsWith("_title") && /[.。．｡]$/u.test(text.trim()) ? { reason: "stop" } : undefined) ??
	faultInMarks(text, original) ??
	faultInLanguage(text, language);

const isAddress = (text: string): boolean => {
	if (text.length > MOST_ADDRESS || !/^https:\/\/[^\s"'<>\\]+$/u.test(text)) {
		return false;
	}
	try {
		const { hostname, username, password } = new URL(text);
		return hostname.includes(".") && username === "" && password === "";
	} catch {
		return false;
	}
};

const isEmail = (text: string): boolean =>
	text.length <= 254 && /^[\w+-]+(?:\.[\w+-]+)*@(?:[a-z\d-]+\.)+[a-z]{2,}$/iu.test(text);

const faultsInProject = (project: Project): readonly (readonly [string, Fault | undefined])[] => [
	["name", faultInWords(project.name, MOST_NAME)],
	["href", isAddress(project.href) ? undefined : { reason: "address" }],
	...LANGUAGES.map(
		(language) =>
			[
				`about.${language}`,
				faultInWords(project.about[language], MOST_ABOUT) ??
					faultInMarks(project.about[language], "") ??
					faultInLanguage(project.about[language], language),
			] as const,
	),
	["id", /^[a-z\d][a-z\d-]{0,39}$/u.test(project.id) ? undefined : { reason: "id" }],
];

const faultInAll = (projects: readonly Project[]): Fault | undefined => {
	if (projects.length > MOST_PROJECTS) {
		return { reason: "many", detail: String(MOST_PROJECTS) };
	}
	if (new Set(projects.map(({ id }) => id)).size < projects.length) {
		return { reason: "id" };
	}
	// The text leads to a card with the projects, and that may not be empty.
	return projects.some(({ isShown }) => isShown) ? undefined : { reason: "none-shown" };
};

/** Everything that is wrong, at most one thing for each field. */
export const problemsIn = (content: Content, base: Content): readonly Problem[] => {
	const found: readonly (readonly [string, Fault | undefined])[] = [
		...LANGUAGES.flatMap((language) =>
			TEXT_KEYS.map(
				(key) =>
					[
						`texts.${language}.${key}`,
						faultInText(key, language, content.texts[language][key], base.texts[language][key]),
					] as const,
			),
		),
		...LINK_KEYS.map((key): readonly [string, Fault | undefined] => {
			const isRight = (key === "email" ? isEmail : isAddress)(content.links[key]);
			return [`links.${key}`, isRight ? undefined : { reason: key === "email" ? key : "address" }];
		}),
		...content.projects.flatMap((project, index) =>
			faultsInProject(project).map(
				([field, fault]) => [`projects[${index}].${field}`, fault] as const,
			),
		),
		["projects", faultInAll(content.projects)],
	];
	return found.flatMap(([path, fault]) => (fault ? [{ path, ...fault }] : []));
};

/** Everything that visitors see once these changes are published. */
export const merge = (base: Content, edits: Edits): Content => ({
	texts: {
		en: { ...base.texts.en, ...edits.texts?.en },
		zh: { ...base.texts.zh, ...edits.texts?.zh },
	},
	links: { ...base.links, ...edits.links },
	projects: arrange(base.projects, edits),
});

/** The fields that say something else than before. Without any there is nothing to write down. */
const changed = <T extends object>(before: T, now: T): Partial<T> | undefined => {
	const fields = (Object.keys(before) as (keyof T)[])
		.map((key) => [key, typeof now[key] === "string" ? now[key].trim() : now[key]] as const)
		.filter(([key, value]) => value !== before[key]);
	return fields.length === 0 ? undefined : (Object.fromEntries(fields) as Partial<T>);
};

const without = <T extends object>(parts: { readonly [K in keyof T]: T[K] | undefined }) =>
	Object.fromEntries(Object.entries(parts).filter(([, part]) => part !== undefined)) as T;

const tidy = (project: Project): Project => ({
	id: project.id,
	name: project.name.trim(),
	href: project.href.trim(),
	about: { en: project.about.en.trim(), zh: project.about.zh.trim() },
	isShown: project.isShown,
});

const editOf = (before: Project, now: Project): ProjectEdit | undefined => {
	const { about: aboutBefore, ...factsBefore } = before;
	const { about: aboutNow, ...factsNow } = now;
	const facts = changed(factsBefore, factsNow);
	const about = changed(aboutBefore, aboutNow);
	return facts || about ? { id: before.id, ...facts, ...(about && { about }) } : undefined;
};

/** What has to be written down to get from the repository's texts to these. */
export const editsOf = (base: Content, content: Content): Edits => {
	const texts = without<NonNullable<Edits["texts"]>>({
		en: changed<Texts>(base.texts.en, content.texts.en),
		zh: changed<Texts>(base.texts.zh, content.texts.zh),
	});
	const known = new Map(base.projects.map((project) => [project.id, project]));
	const projects = content.projects.flatMap((project) => {
		const before = known.get(project.id);
		return (before && editOf(before, project)) ?? [];
	});
	const added = content.projects.filter(({ id }) => !known.has(id)).map(tidy);
	const order = content.projects.map(({ id }) => id);
	const usual = arrange(base.projects, { added }).map(({ id }) => id);
	return without<Edits>({
		texts: Object.keys(texts).length === 0 ? undefined : texts,
		links: changed<Links>(base.links, content.links),
		projects: projects.length === 0 ? undefined : projects,
		added: added.length === 0 ? undefined : added,
		order: order.join(" ") === usual.join(" ") ? undefined : order,
	});
};

const fieldsOf = ({ texts, links, projects }: Content): ReadonlyMap<string, string> =>
	new Map([
		...LANGUAGES.flatMap((language) =>
			TEXT_KEYS.map((key) => [`texts.${language}.${key}`, texts[language][key].trim()] as const),
		),
		...LINK_KEYS.map((key) => [`links.${key}`, links[key].trim()] as const),
		...projects.map(
			(project) => [`projects.${project.id}`, JSON.stringify(tidy(project))] as const,
		),
		["order", projects.map(({ id }) => id).join(" ")],
	]);

/** The fields in which two versions differ. A project is one field, named by its id. */
export const differences = (one: Content, other: Content): readonly string[] => {
	const [before, now] = [fieldsOf(one), fieldsOf(other)];
	return [...new Set([...before.keys(), ...now.keys()])].filter(
		(field) => before.get(field) !== now.get(field),
	);
};

/** The form that changes have to have. A field that is not named here is a mistake. */
type Shape =
	| "string"
	| "boolean"
	| { readonly each: Shape }
	| { readonly fields: Readonly<Record<string, Shape>>; readonly needs: readonly string[] };

const words = (keys: readonly string[], needs: readonly string[] = []): Shape => ({
	fields: Object.fromEntries(keys.map((key) => [key, "string"] as const)),
	needs,
});
const PROJECT = { id: "string", name: "string", href: "string", isShown: "boolean" } as const;
const EDITS: Shape = {
	fields: {
		texts: { fields: { en: words(TEXT_KEYS), zh: words(TEXT_KEYS) }, needs: [] },
		links: words(LINK_KEYS),
		projects: { each: { fields: { ...PROJECT, about: words(LANGUAGES) }, needs: ["id"] } },
		added: {
			each: {
				fields: { ...PROJECT, about: words(LANGUAGES, LANGUAGES) },
				needs: [...Object.keys(PROJECT), "about"],
			},
		},
		order: { each: "string" },
	},
	needs: [],
};

const has = (value: unknown, shape: Shape): boolean => {
	if (typeof shape === "string") {
		return typeof value === shape;
	}
	if ("each" in shape) {
		return Array.isArray(value) && value.every((one) => has(one, shape.each));
	}
	return (
		typeof value === "object" &&
		value !== null &&
		!Array.isArray(value) &&
		shape.needs.every((key) => Object.hasOwn(value, key)) &&
		Object.entries(value).every(([key, one]) => {
			const part = Object.hasOwn(shape.fields, key) ? shape.fields[key] : undefined;
			return part !== undefined && has(one, part);
		})
	);
};

/** Whether something from outside is a set of changes. What the changes say is another question. */
export const isEdits = (value: unknown): value is Edits => has(value, EDITS);

/** Whether visitors can be shown the repository's texts with these changes over them. */
export const fits = (base: Content, edits: Edits): boolean =>
	problemsIn(merge(base, edits), base).length === 0;
