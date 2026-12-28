/** What a search engine needs from a page, judged by facts that somebody else has read from it. */
import type { Tone } from "./admin.ts";

/** What stands in the HTML of a page, and in the headers that came with it. */
export interface PageFacts {
	/** The address the page should be known by. */
	readonly url: string;
	readonly status: number;
	/** The language that the page says it is in. */
	readonly language: string;
	readonly title: string;
	readonly description: string;
	readonly headings: readonly string[];
	readonly canonicals: readonly string[];
	readonly alternates: readonly { readonly language: string; readonly url: string }[];
	readonly image: string;
	/** Every JSON-LD script, as it is written. */
	readonly data: readonly string[];
	/** What the page and its headers tell robots. */
	readonly robots: readonly string[];
}

export interface SiteFacts {
	readonly robots: { readonly status: number; readonly text: string };
	/** The addresses in the sitemap. Nothing, when there is no sitemap that can be read. */
	readonly sitemap: readonly string[] | undefined;
}

export type CheckName =
	| "status"
	| "index"
	| "robots"
	| "sitemap"
	| "title"
	| "description"
	| "heading"
	| "canonical"
	| "alternates"
	| "image"
	| "data";

export interface Check {
	readonly name: CheckName;
	readonly tone: Tone;
	/** What was found, in the words of the page. */
	readonly found: string;
}

export interface Report {
	readonly url: string;
	/** The worst first. */
	readonly checks: readonly Check[];
}

const WIDE =
	/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303F\uFF00-\uFFEF]/gu;

/**
 * Results have room for a width, not for a number of characters, and Chinese ones are twice as
 * wide.
 */
export const widthOf = (text: string): number => text.length + (text.match(WIDE)?.length ?? 0);

const TITLE = [10, 60] as const;
const DESCRIPTION = [50, 160] as const;

const lengthTone = (text: string, [least, most]: readonly [number, number]): Tone => {
	const width = widthOf(text.trim());
	return width === 0 ? "poor" : width < least || width > most ? "fair" : "good";
};

const addressOf = (url: string): string => (URL.canParse(url) ? new URL(url).href : url);
const isSame = (one: string, other: string): boolean => addressOf(one) === addressOf(other);

/** Whether a rule for robots takes the page out of the results. It may name the robot it is for. */
const isHidden = (rules: readonly string[]): boolean =>
	rules
		.flatMap((rule) => rule.toLowerCase().split(","))
		.map((rule) => rule.trim())
		.filter((rule) => !rule.includes("max-"))
		.some((rule) => /(?:^|:\s*)(?:noindex|none)$/u.test(rule));

interface Rule {
	readonly isAllowed: boolean;
	readonly path: string;
}

/** The rules of robots.txt for one robot, or those for all when it has none of its own. */
const rulesFor = (text: string, robot: string): readonly Rule[] => {
	const groups = new Map<string, Rule[]>();
	let names: string[] = [];
	let isNaming = false;
	for (const line of text.split(/\r?\n/u)) {
		const [, field = "", value = ""] = /^\s*([\w-]+)\s*:\s*([^#]*)/u.exec(line) ?? [];
		const key = field.toLowerCase();
		if (key === "user-agent") {
			// Names that follow each other share the rules after them.
			names = isNaming ? names : [];
			isNaming = true;
			names.push(value.trim().toLowerCase());
		} else if (key === "allow" || key === "disallow") {
			isNaming = false;
			for (const name of names) {
				const rules = groups.get(name) ?? [];
				rules.push({ isAllowed: key === "allow", path: value.trim() });
				groups.set(name, rules);
			}
		}
	}
	return groups.get(robot) ?? groups.get("*") ?? [];
};

/** A star stands for anything, and a dollar at the end for the end. The rest is only text. */
const matches = (rule: string, path: string): boolean => {
	const pattern = rule
		.replaceAll(/[\\^$.+?()[\]{}|/]/gu, String.raw`\$&`)
		.replaceAll("*", ".*")
		.replace(/\\\$$/u, "$$");
	return new RegExp(`^${pattern}`, "u").test(path);
};

/** Whether robots.txt lets a robot in. The longest rule wins, and of two equal ones the kinder. */
export const isAllowed = (text: string, path: string, robot = "googlebot"): boolean => {
	const [first] = rulesFor(text, robot)
		.filter((rule) => rule.path !== "" && matches(rule.path, path))
		.toSorted(
			(one, other) =>
				other.path.length - one.path.length || Number(other.isAllowed) - Number(one.isAllowed),
		);
	return first?.isAllowed ?? true;
};

const languageOf = (tag: string): string => tag.toLowerCase().split("-")[0] ?? "";

/** Every page has to name itself and all the others, or a search engine believes none of them. */
const alternatesTone = (page: PageFacts, pages: readonly PageFacts[]): Tone => {
	const { alternates } = page;
	const names = (from: PageFacts, to: PageFacts) =>
		from.alternates.some(
			({ language, url }) =>
				isSame(url, to.url) && languageOf(language) === languageOf(to.language),
		);
	const isMutual = pages.every((other) => names(page, other) && names(other, page));
	const isKnown = alternates.every(({ url }) => pages.some((other) => isSame(url, other.url)));
	if (!isMutual || !isKnown) {
		return "poor";
	}
	return alternates.some(({ language }) => language.toLowerCase() === "x-default")
		? "good"
		: "fair";
};

const isObject = (value: unknown): value is Readonly<Record<string, unknown>> =>
	typeof value === "object" && value !== null;

/** The types that one JSON-LD script describes. Nothing, when a search engine cannot read it. */
const typesOf = (text: string): readonly string[] | undefined => {
	try {
		const value: unknown = JSON.parse(text);
		const things = (Array.isArray(value) ? value : [value]).flatMap((thing: unknown) =>
			isObject(thing) && Array.isArray(thing["@graph"]) ? (thing["@graph"] as unknown[]) : [thing],
		);
		const types = things.map((thing) => (isObject(thing) ? thing["@type"] : undefined));
		return types.length === 0 || types.includes(undefined) ? undefined : types.map(String);
	} catch {
		return undefined;
	}
};

const dataCheck = (scripts: readonly string[]): Omit<Check, "name"> => {
	const types = scripts.map(typesOf);
	return {
		tone: scripts.length === 0 ? "fair" : types.includes(undefined) ? "poor" : "good",
		found: types.flatMap((some) => some ?? []).join(", "),
	};
};

/** A file that is not there forbids nothing. One that cannot be fetched stops the robots. */
const robotsTone = ({ status, text }: SiteFacts["robots"], url: string): Tone => {
	if (status === 429 || status >= 500) {
		return "poor";
	}
	return status >= 400 || isAllowed(text, new URL(url).pathname) ? "good" : "poor";
};

const only = (values: readonly string[]): string => values.join(" · ");
const TONES: readonly Tone[] = ["poor", "fair", "good"];

const checksOf = (
	page: PageFacts,
	pages: readonly PageFacts[],
	site: SiteFacts,
): readonly Check[] => {
	const { url, title, description, headings, canonicals, alternates, image, robots } = page;
	const [canonical] = canonicals;
	const [heading = ""] = headings;
	return [
		{ name: "status", tone: page.status === 200 ? "good" : "poor", found: String(page.status) },
		{ name: "index", tone: isHidden(robots) ? "poor" : "good", found: only(robots) },
		{ name: "robots", tone: robotsTone(site.robots, url), found: String(site.robots.status) },
		{
			name: "sitemap",
			tone: site.sitemap?.some((one) => isSame(one, url)) ? "good" : "poor",
			found: site.sitemap === undefined ? "" : String(site.sitemap.length),
		},
		{ name: "title", tone: lengthTone(title, TITLE), found: title },
		{ name: "description", tone: lengthTone(description, DESCRIPTION), found: description },
		{
			name: "heading",
			tone: heading.trim() === "" ? "poor" : headings.length > 1 ? "fair" : "good",
			found: only(headings),
		},
		{
			name: "canonical",
			tone:
				canonical === undefined
					? "fair"
					: canonicals.every((one) => isSame(one, url))
						? "good"
						: "poor",
			found: only(canonicals),
		},
		{
			name: "alternates",
			tone: alternatesTone(page, pages),
			found: only(alternates.map(({ language }) => language)),
		},
		{ name: "image", tone: image.startsWith("https://") ? "good" : "fair", found: image },
		{ name: "data", ...dataCheck(page.data) },
	];
};

/** Judges pages that are the same page in different languages. */
export const reportsOf = (pages: readonly PageFacts[], site: SiteFacts): readonly Report[] =>
	pages.map((page) => ({
		url: page.url,
		checks: checksOf(page, pages, site).toSorted(
			(one, other) => TONES.indexOf(one.tone) - TONES.indexOf(other.tone),
		),
	}));

/** How a search word or a page does in Google's results. */
export interface Hit {
	readonly name: string;
	readonly clicks: number;
	readonly impressions: number;
	/** Between 0 and 1. */
	readonly ctr: number;
	/** 1 is the top of the results. */
	readonly position: number;
}

export interface SearchDay {
	readonly at: string;
	readonly clicks: number;
	readonly impressions: number;
}

export interface Sitemap {
	readonly url: string;
	/** When Google last read it. Empty when it never has. */
	readonly read: string;
	readonly isPending: boolean;
	readonly pages: number;
	readonly errors: number;
	readonly warnings: number;
}

export interface Google {
	readonly total: Omit<Hit, "name">;
	readonly days: readonly SearchDay[];
	/** The first day that Google is still counting. Empty when all of them are done. */
	readonly unfinished: string;
	readonly queries: readonly Hit[];
	readonly pages: readonly Hit[];
	readonly sitemaps: readonly Sitemap[];
}

const DAY_MS = 86_400_000;

/** Google leaves out days without anything. The days after its last one it does not know yet. */
export const searchDaysOf = (rows: readonly SearchDay[], from: string): readonly SearchDay[] => {
	const known = new Map(rows.map((row) => [row.at, row]));
	const last = [...known.keys()].toSorted().at(-1);
	const start = Date.parse(from);
	const length = last === undefined ? 0 : Math.round((Date.parse(last) - start) / DAY_MS) + 1;
	return Array.from({ length }, (_, index) => {
		const at = new Date(start + index * DAY_MS).toISOString().slice(0, 10);
		return known.get(at) ?? { at, clicks: 0, impressions: 0 };
	});
};
