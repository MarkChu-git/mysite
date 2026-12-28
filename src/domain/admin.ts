/** What the admin pages show, and how the rows of Cloudflare become it. */

export const RANGES = { day: 1, week: 7, month: 30 } as const;
export type Range = keyof typeof RANGES;

export const HOSTS = {
	all: ["markos.cat", "blog.markos.cat"],
	site: ["markos.cat"],
	blog: ["blog.markos.cat"],
} as const;
export type Host = keyof typeof HOSTS;

/** How often something was asked for. */
export interface Share {
	readonly name: string;
	readonly count: number;
}

export interface Point {
	/** The start of an hour or of a day. */
	readonly at: string;
	readonly requests: number;
	/** Pages opened in a browser that ran them, which most robots do not. */
	readonly views: number;
}

export interface Visitor {
	readonly ip: string;
	readonly country: string;
	readonly device: string;
	readonly browser: string;
	readonly system: string;
	/** What Cloudflare knows the robot as. Empty for people, and for robots that hide. */
	readonly robot: string;
	readonly requests: number;
	readonly visits: number;
	readonly first: string;
	readonly last: string;
}

export interface Broken {
	readonly host: string;
	readonly path: string;
	readonly status: number;
	readonly count: number;
}

export interface Traffic {
	readonly requests: number;
	readonly visits: number;
	readonly views: number;
	readonly bytes: number;
	readonly points: readonly Point[];
	readonly visitors: readonly Visitor[];
	/** There were more visitors than fit into one answer. */
	readonly isPartial: boolean;
	/** The address from which the owner is looking at this. */
	readonly own: string;
	readonly pages: readonly Share[];
	readonly referrers: readonly Share[];
	readonly countries: readonly Share[];
	readonly systems: readonly Share[];
	readonly browsers: readonly Share[];
}

/** One request of one visitor. */
export interface Step {
	readonly at: string;
	readonly host: string;
	readonly path: string;
	readonly status: number;
	readonly agent: string;
	/** How often within the same second. */
	readonly count: number;
}

export interface Speed {
	readonly host: string;
	readonly samples: number;
	/** Milliseconds that three of four visits stay under. */
	readonly lcp: number;
	readonly inp: number;
	readonly fcp: number;
	readonly ttfb: number;
	/** How much the page jumps. It has no unit. */
	readonly cls: number;
}

export interface Worker {
	readonly name: string;
	readonly requests: number;
	readonly errors: number;
	/** Milliseconds of computing. */
	readonly cpu: number;
}

export interface Health {
	readonly speeds: readonly Speed[];
	readonly workers: readonly Worker[];
	readonly statuses: readonly Share[];
	readonly broken: readonly Broken[];
}

export interface Crawler {
	readonly name: string;
	readonly kind: string;
	readonly count: number;
	readonly pages: readonly string[];
	readonly last: string;
}

export interface Search {
	readonly crawlers: readonly Crawler[];
	readonly engines: readonly Share[];
}

export interface VisitorRow {
	readonly count: number;
	readonly sum: { readonly visits: number };
	readonly dimensions: {
		readonly clientIP: string;
		readonly clientCountryName: string;
		readonly clientDeviceType: string;
		readonly userAgentBrowser: string;
		readonly userAgentOS: string;
		readonly verifiedBotCategory: string;
	};
}

export interface HourRow {
	readonly dimensions: { readonly clientIP: string; readonly datetimeHour: string };
}

/** One line for each address. What it used most says what it is. */
export const visitorsOf = (
	rows: readonly VisitorRow[],
	hours: readonly HourRow[],
): readonly Visitor[] => {
	const seen = new Map<string, { first: string; last: string }>();
	for (const { dimensions } of hours) {
		const { clientIP: ip, datetimeHour: at } = dimensions;
		const known = seen.get(ip);
		seen.set(ip, {
			first: known === undefined || at < known.first ? at : known.first,
			last: known === undefined || at > known.last ? at : known.last,
		});
	}
	const visitors = new Map<string, Visitor>();
	for (const { count, sum, dimensions } of rows.toSorted((one, other) => other.count - one.count)) {
		const ip = dimensions.clientIP;
		const known = visitors.get(ip);
		visitors.set(
			ip,
			known
				? { ...known, requests: known.requests + count, visits: known.visits + sum.visits }
				: {
						ip,
						country: dimensions.clientCountryName,
						device: dimensions.clientDeviceType,
						browser: dimensions.userAgentBrowser,
						system: dimensions.userAgentOS,
						robot: dimensions.verifiedBotCategory,
						requests: count,
						visits: sum.visits,
						first: seen.get(ip)?.first ?? "",
						last: seen.get(ip)?.last ?? "",
					},
		);
	}
	return [...visitors.values()].toSorted(
		(one, other) => other.last.localeCompare(one.last) || other.requests - one.requests,
	);
};

/** Adds up rows that have the same name, the most frequent first. */
export const sharesOf = (rows: readonly Share[], most = 12): readonly Share[] => {
	const counts = new Map<string, number>();
	for (const { name, count } of rows) {
		counts.set(name, (counts.get(name) ?? 0) + count);
	}
	return [...counts]
		.map(([name, count]) => ({ name, count }))
		.toSorted((one, other) => other.count - one.count)
		.slice(0, most);
};

/** Every hour or day between two moments, also those in which nothing happened. */
export const pointsOf = (
	from: Date,
	to: Date,
	isHourly: boolean,
	requests: ReadonlyMap<string, number>,
	views: ReadonlyMap<string, number>,
): readonly Point[] => {
	const step = isHourly ? 3_600_000 : 86_400_000;
	const start = Math.floor(from.getTime() / step) * step;
	return Array.from({ length: Math.floor((to.getTime() - start) / step) + 1 }, (_, index) => {
		const iso = new Date(start + index * step).toISOString();
		const at = isHourly ? `${iso.slice(0, 19)}Z` : iso.slice(0, 10);
		return { at, requests: requests.get(at) ?? 0, views: views.get(at) ?? 0 };
	});
};

/** Names that say more than the whole line a robot introduces itself with. */
const ROBOT = /([\w.-]*(?:bot|crawler|spider|search|dataprovider|slurp|fetcher)[\w.-]*)/iu;

export const robotOf = (agent: string): string => ROBOT.exec(agent)?.[1] ?? agent.slice(0, 40);

export interface CrawlRow {
	readonly count: number;
	readonly dimensions: {
		readonly userAgent: string;
		readonly verifiedBotCategory: string;
		readonly clientRequestHTTPHost: string;
		readonly clientRequestPath: string;
		readonly date: string;
	};
}

export const crawlersOf = (rows: readonly CrawlRow[]): readonly Crawler[] => {
	const crawlers = new Map<
		string,
		{ kind: string; count: number; pages: Set<string>; last: string }
	>();
	for (const { count, dimensions } of rows) {
		const name = robotOf(dimensions.userAgent);
		const known = crawlers.get(name) ?? {
			kind: dimensions.verifiedBotCategory,
			count: 0,
			pages: new Set<string>(),
			last: "",
		};
		known.count += count;
		known.pages.add(`${dimensions.clientRequestHTTPHost}${dimensions.clientRequestPath}`);
		known.last = dimensions.date > known.last ? dimensions.date : known.last;
		crawlers.set(name, known);
	}
	return [...crawlers]
		.map(([name, { kind, count, pages, last }]) => ({ name, kind, count, pages: [...pages], last }))
		.toSorted((one, other) => other.count - one.count);
};

/** Their search pages. Mail and documents of the same companies are no search. */
const ENGINE =
	/^(?:(?:www\.|m\.)?(?:google|baidu|sogou|so|yandex|ecosia|duckduckgo|perplexity)\.[a-z.]+|(?:www\.|cn\.)?bing\.com|(?:[a-z]+\.)?search\.yahoo\.com|search\.brave\.com|chatgpt\.com)$/iu;

/** Whether somebody came from a search. */
export const isEngine = (host: string): boolean => ENGINE.test(host);
