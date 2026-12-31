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
	readonly bytes: number;
	/** Different addresses. */
	readonly visitors: number;
	readonly visits: number;
	/** Pages opened in a browser that ran them, which most robots do not. */
	readonly views: number;
}

/** A part of what happened in an hour or on a day. */
export interface Layer {
	readonly at: string;
	readonly name: string;
	readonly count: number;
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
	/** The requests in each of 24 equal parts of the time that is looked at. */
	readonly activity: readonly number[];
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
	/** Not all visitors are known: there were too many, or Cloudflare only kept a sample. */
	readonly isPartial: boolean;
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

/** Visits that Google counts as good, as fair and as poor. */
export type Grades = readonly [good: number, fair: number, poor: number];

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
	readonly grades: Readonly<Record<"lcp" | "inp" | "fcp" | "ttfb" | "cls", Grades>>;
}

export interface Worker {
	readonly name: string;
	readonly requests: number;
	readonly errors: number;
	/** Milliseconds of computing. */
	readonly cpu: number;
	/** `ok` and `failed` runs over time. */
	readonly runs: readonly Layer[];
}

export interface Health {
	readonly speeds: readonly Speed[];
	readonly workers: readonly Worker[];
	/** Answers over time, by the first digit of their status. */
	readonly flow: readonly Layer[];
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
	/** What the robots asked for, by their kind. */
	readonly crawls: readonly Layer[];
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
	readonly count: number;
	readonly dimensions: { readonly clientIP: string; readonly datetimeHour: string };
}

const PARTS = 24;
const nothingYet = (): number[] => Array.from({ length: PARTS }, () => 0);

/** One line for each address. What it used most says what it is. */
export const visitorsOf = (
	rows: readonly VisitorRow[],
	hours: readonly HourRow[],
	from: Date,
	to: Date,
): readonly Visitor[] => {
	const part = (to.getTime() - from.getTime()) / PARTS;
	const seen = new Map<string, { first: string; last: string; activity: number[] }>();
	for (const { count, dimensions } of hours) {
		const { clientIP: ip, datetimeHour: at } = dimensions;
		const known = seen.get(ip) ?? {
			first: at,
			last: at,
			activity: nothingYet(),
		};
		known.first = at < known.first ? at : known.first;
		known.last = at > known.last ? at : known.last;
		// The first hour begins before the time that is looked at, and belongs to its first part.
		const index = Math.floor((Date.parse(at) - from.getTime()) / part);
		const place = Math.min(PARTS - 1, Math.max(0, index));
		known.activity[place] = (known.activity[place] ?? 0) + count;
		seen.set(ip, known);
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
						...(seen.get(ip) ?? { first: "", last: "", activity: nothingYet() }),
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
export const momentsOf = (from: Date, to: Date, isHourly: boolean): readonly string[] => {
	const step = isHourly ? 3_600_000 : 86_400_000;
	const start = Math.floor(from.getTime() / step) * step;
	return Array.from({ length: Math.floor((to.getTime() - start) / step) + 1 }, (_, index) => {
		const iso = new Date(start + index * step).toISOString();
		return isHourly ? `${iso.slice(0, 19)}Z` : iso.slice(0, 10);
	});
};

/** How many different addresses there were in each hour or on each day. */
export const crowdOf = (hours: readonly HourRow[], isHourly: boolean): Map<string, number> => {
	const crowds = new Map<string, Set<string>>();
	for (const { dimensions } of hours) {
		const at = isHourly ? dimensions.datetimeHour : dimensions.datetimeHour.slice(0, 10);
		crowds.set(at, (crowds.get(at) ?? new Set()).add(dimensions.clientIP));
	}
	return new Map([...crowds].map(([at, { size }]) => [at, size]));
};

/** Adds up what has the same name and moment, and fills in the moments without any. */
export const layersOf = (
	moments: readonly string[],
	names: readonly string[],
	rows: readonly Layer[],
): readonly Layer[] => {
	const counts = new Map<string, number>();
	for (const { at, name, count } of rows) {
		const key = `${at} ${name}`;
		counts.set(key, (counts.get(key) ?? 0) + count);
	}
	return names.flatMap((name) =>
		moments.map((at) => ({ at, name, count: counts.get(`${at} ${name}`) ?? 0 })),
	);
};

/** The kinds of answers, by the first digit of their status. */
export const ANSWERS = ["2xx", "3xx", "4xx", "5xx"] as const;

export const answerOf = (status: number): string =>
	status < 300 ? "2xx" : `${Math.floor(status / 100)}xx`;

export type Tone = "good" | "fair" | "poor";
export type Metric = "lcp" | "inp" | "fcp" | "ttfb" | "cls";

/**
 * What Google calls good, and what it calls poor. The numbers themselves still belong to the better
 * side.
 */
const LIMITS: Readonly<Record<Metric, readonly [good: number, poor: number]>> = {
	lcp: [2500, 4000],
	inp: [200, 500],
	fcp: [1800, 3000],
	ttfb: [800, 1800],
	cls: [0.1, 0.25],
};

/**
 * How good a speed is. Nothing, when nobody measured it: only a page that never jumps has a true
 * zero.
 */
export const toneOf = (metric: Metric, value: number): Tone | undefined => {
	if (value <= 0 && metric !== "cls") {
		return undefined;
	}
	const [good, poor] = LIMITS[metric];
	return value <= good ? "good" : value <= poor ? "fair" : "poor";
};

/** What scanners try on every site: secrets, other people's software, and forgotten copies. */
const PROBES: readonly RegExp[] = [
	/^\/\.(?!well-known\/)/iu,
	/\/\.(?:env|git|aws|ssh|svn|ds_store)/iu,
	/\/wp-/iu,
	/\/(?:wordpress|cgi-bin|phpmyadmin|pma|actuator|vendor|solr|_ignition|_profiler|telescope)(?:\/|$)/iu,
	/\/(?:server-status|boaform|hnap1|owa|autodiscover)(?:\/|$)/iu,
	/\.(?:php\d?|aspx?|jsp|cgi|env|sql|bak|old|swp|ini|pem|key)(?:[/~]|$)/iu,
	/\/(?:config|secrets?|credentials)\.\w+$/iu,
	// An archive deeper in the site can be a real download.
	/^\/[^/]+\.(?:zip|rar|7z|tar|tgz|gz)$/iu,
];
/** What browsers and apps look for by themselves, whether a page mentions it or not. */
const HABIT =
	/^\/(?:\.well-known\/|favicon\.ico$|apple-touch-icon|(?:app-)?ads\.txt$|browserconfig\.xml$)/iu;

/** Why an address failed. Only the first is a fault of the site. */
export type Cause = "fault" | "refusal" | "habit" | "probe";
const CAUSES: readonly Cause[] = ["fault", "refusal", "habit", "probe"];

/** A server that breaks is at fault itself, no matter who asked and for what. */
export const causeOf = ({ path, status }: Pick<Broken, "path" | "status">): Cause => {
	if (status >= 500) {
		return "fault";
	}
	if (PROBES.some((probe) => probe.test(path))) {
		return "probe";
	}
	if (HABIT.test(path)) {
		return "habit";
	}
	// Saying no, as with 403 or 429, is on purpose. A page that is not there is a dead end.
	return status === 404 || status === 410 ? "fault" : "refusal";
};

export type Failure = Broken & { readonly cause: Cause };

/** What is broken comes first, and in that what fails most often. */
export const failuresOf = (broken: readonly Broken[]): readonly Failure[] =>
	broken
		.map(({ host, path, status, count }) => ({
			host,
			path,
			status,
			count,
			cause: causeOf({ path, status }),
		}))
		.toSorted(
			(one, other) =>
				CAUSES.indexOf(one.cause) - CAUSES.indexOf(other.cause) || other.count - one.count,
		);

/** Something that the owner has to look at. */
export type Alert = { readonly tone: "fair" | "poor" } & (
	| {
			readonly kind: "worker";
			readonly name: string;
			readonly count: number;
			readonly rate: number;
	  }
	/** The server's own errors on one host, with the address that has the most of them. */
	| {
			readonly kind: "server";
			readonly name: string;
			readonly count: number;
			readonly path: string;
	  }
	| {
			readonly kind: "link";
			readonly name: string;
			readonly count: number;
			readonly status: number;
	  }
	| {
			readonly kind: "speed";
			readonly name: string;
			readonly metric: Metric;
			readonly value: number;
	  }
);

/** Fewer than this can be chance. */
const FEW = 10;
const MANY = 100;
const MOST_LINKS = 5;
/** The three by which Google judges a page. The others only help to find out why. */
const VITAL = ["lcp", "inp", "cls"] as const;

/** All that needs attention, the worst first. Nothing means that all is well. */
export const alertsOf = ({ speeds, workers, broken }: Health): readonly Alert[] => {
	const failures = failuresOf(broken).filter(({ cause }) => cause === "fault");
	const alerts: Alert[] = [];
	for (const { name, requests, errors } of workers) {
		const rate = errors / Math.max(1, requests);
		if (errors >= FEW) {
			alerts.push({
				kind: "worker",
				tone: errors >= MANY || rate >= 0.01 ? "poor" : "fair",
				name,
				count: errors,
				rate,
			});
		}
	}
	const servers = new Map<string, { count: number; path: string }>();
	for (const { host, path, status, count } of failures) {
		if (status >= 500) {
			const known = servers.get(host);
			servers.set(host, { count: (known?.count ?? 0) + count, path: known?.path ?? path });
		}
	}
	for (const [name, { count, path }] of servers) {
		alerts.push({ kind: "server", tone: count >= FEW ? "poor" : "fair", name, count, path });
	}
	for (const { host, path, status, count } of failures
		.filter((one) => one.status < 500 && one.count >= FEW)
		.slice(0, MOST_LINKS)) {
		alerts.push({
			kind: "link",
			tone: count >= MANY ? "poor" : "fair",
			name: `${host}${path}`,
			count,
			status,
		});
	}
	for (const speed of speeds.filter(({ samples }) => samples >= FEW)) {
		for (const metric of VITAL) {
			if (toneOf(metric, speed[metric]) === "poor") {
				alerts.push({
					kind: "speed",
					tone: "fair",
					name: speed.host,
					metric,
					value: speed[metric],
				});
			}
		}
	}
	return [
		...alerts.filter(({ tone }) => tone === "poor"),
		...alerts.filter(({ tone }) => tone === "fair"),
	];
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
