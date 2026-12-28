/** Asks Cloudflare what it knows about the visitors. It counts them anyway, so the site does not. */
import {
	crawlersOf,
	HOSTS,
	isEngine,
	pointsOf,
	RANGES,
	sharesOf,
	visitorsOf,
	type CrawlRow,
	type Health,
	type Host,
	type HourRow,
	type Range,
	type Search,
	type Step,
	type Traffic,
	type VisitorRow,
} from "#/domain/admin.ts";

/** These name things and open nothing. */
const ACCOUNT = "93a5018fb553f88b5a7e67f2bdd52bcb";
const ZONE = "dc52285b623d9ff5535e7988eb904970";
const SITE_TAG = "4aeb1d54b54843a1b5f362a0a9bdfcb8";
const WORKERS = ["mysite", "blog"];
const DAY_MS = 86_400_000;
/** More rows than these do not come in one answer. */
const MOST_VISITORS = 5000;
const MOST_HOURS = 10_000;

/** The way out to the network, which tests replace. */
export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface Question {
	readonly range: Range;
	readonly host: Host;
}

interface Row<Dimensions extends string, Sums extends string = never> {
	readonly count: number;
	readonly sum: Readonly<Record<Sums, number>>;
	readonly dimensions: Readonly<Record<Dimensions, string>>;
}

export class CloudflareError extends Error {
	override readonly name = "CloudflareError";
}

/** The last day by the hour, or whole days of UTC with today as the last one. */
const spanOf = ({ range }: Question, now: Date) => ({
	from: new Date(
		range === "day"
			? now.getTime() - DAY_MS + 60_000
			: (Math.floor(now.getTime() / DAY_MS) - RANGES[range] + 1) * DAY_MS,
	),
	to: now,
});

/**
 * What belongs to the visitors: neither the site's own requests, nor the owner looking at this.
 * Others who try these addresses are there to be seen.
 */
const filtersOf = (question: Question, now: Date, own: string) => {
	const { from, to } = spanOf(question, now);
	const span = { datetime_geq: from.toISOString(), datetime_leq: to.toISOString() };
	const hosts = HOSTS[question.host];
	return {
		requests: {
			...span,
			requestSource: "eyeball",
			clientRequestHTTPHost_in: hosts,
			OR: [
				{ clientIP_neq: own },
				{
					AND: [
						{ clientRequestPath_notlike: "/admin%" },
						{ clientRequestPath_notlike: "/api/admin%" },
						{ clientRequestPath_notlike: "/api/auth%" },
					],
				},
			],
		},
		views: { ...span, siteTag: SITE_TAG, requestHost_in: hosts, requestPath_notlike: "/admin%" },
		vitals: { ...span, siteTag: SITE_TAG, requestHost_in: hosts, requestPath_notlike: "/admin%" },
		workers: { ...span, scriptName_in: WORKERS },
	};
};

const REQUESTS = "ZoneHttpRequestsAdaptiveGroupsFilter_InputObject!";
const VIEWS = "AccountRumPageloadEventsAdaptiveGroupsFilter_InputObject!";
const VITALS = "AccountRumWebVitalsEventsAdaptiveGroupsFilter_InputObject!";
const INVOCATIONS = "AccountWorkersInvocationsAdaptiveFilter_InputObject!";

/** `own` is the address from which the owner is looking. */
export const makeCloudflare = (token: string, own: string, http: Fetch = fetch) => {
	const ask = async (
		query: string,
		variables: Readonly<Record<string, unknown>>,
	): Promise<{ readonly zone: unknown; readonly account: unknown }> => {
		const response = await http("https://api.cloudflare.com/client/v4/graphql", {
			method: "POST",
			headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
			body: JSON.stringify({ query, variables: { zone: ZONE, account: ACCOUNT, ...variables } }),
			signal: AbortSignal.timeout(20_000),
		});
		if (!response.ok) {
			throw new CloudflareError(`Cloudflare answered ${response.status}`);
		}
		const { data, errors } = await response.json<{
			data: {
				viewer: { zones?: readonly unknown[]; accounts?: readonly unknown[] };
			} | null;
			errors?: readonly { readonly message: string }[] | null;
		}>();
		if (data === null || (errors?.length ?? 0) > 0) {
			throw new CloudflareError(errors?.map(({ message }) => message).join("; ") ?? "No data");
		}
		const { zones, accounts } = data.viewer;
		return { zone: zones?.[0], account: accounts?.[0] };
	};

	const traffic = async (question: Question, now = new Date()): Promise<Traffic> => {
		const isHourly = question.range === "day";
		const time = isHourly ? "datetimeHour" : "date";
		const { requests, views } = filtersOf(question, now, own);
		type Groups<D extends string, S extends string = never> = readonly Row<D, S>[];
		const { zone, account } = (await ask(
			`query ($zone: string!, $account: string!, $requests: ${REQUESTS}, $views: ${VIEWS}) { viewer {
				zones(filter: { zoneTag: $zone }) {
					total: httpRequestsAdaptiveGroups(limit: 1, filter: $requests) { count sum { visits edgeResponseBytes } }
					times: httpRequestsAdaptiveGroups(limit: 1000, orderBy: [${time}_ASC], filter: $requests) { count dimensions { ${time} } }
					who: httpRequestsAdaptiveGroups(limit: ${MOST_VISITORS}, orderBy: [count_DESC], filter: $requests) { count sum { visits } dimensions { clientIP clientCountryName clientDeviceType userAgentBrowser userAgentOS verifiedBotCategory } }
					hours: httpRequestsAdaptiveGroups(limit: ${MOST_HOURS}, orderBy: [datetimeHour_DESC], filter: $requests) { count dimensions { clientIP datetimeHour } }
				}
				accounts(filter: { accountTag: $account }) {
					times: rumPageloadEventsAdaptiveGroups(limit: 1000, orderBy: [${time}_ASC], filter: $views) { count sum { visits } dimensions { ${time} } }
					pages: rumPageloadEventsAdaptiveGroups(limit: 50, orderBy: [count_DESC], filter: $views) { count dimensions { requestHost requestPath } }
					referrers: rumPageloadEventsAdaptiveGroups(limit: 50, orderBy: [count_DESC], filter: $views) { count dimensions { refererHost } }
					countries: rumPageloadEventsAdaptiveGroups(limit: 50, orderBy: [count_DESC], filter: $views) { count dimensions { countryName } }
					systems: rumPageloadEventsAdaptiveGroups(limit: 50, orderBy: [count_DESC], filter: $views) { count dimensions { userAgentOS } }
					browsers: rumPageloadEventsAdaptiveGroups(limit: 50, orderBy: [count_DESC], filter: $views) { count dimensions { userAgentBrowser } }
				}
			} }`,
			{ requests, views },
		)) as {
			readonly zone: {
				readonly total: Groups<never, "visits" | "edgeResponseBytes">;
				readonly times: Groups<string>;
				readonly who: readonly VisitorRow[];
				readonly hours: readonly HourRow[];
			};
			readonly account: {
				readonly times: Groups<string, "visits">;
				readonly pages: Groups<"requestHost" | "requestPath">;
				readonly referrers: Groups<"refererHost">;
				readonly countries: Groups<"countryName">;
				readonly systems: Groups<"userAgentOS">;
				readonly browsers: Groups<"userAgentBrowser">;
			};
		};
		const timesOf = (rows: Groups<string>) =>
			new Map(rows.map(({ count, dimensions }) => [dimensions[time] ?? "", count]));
		const by = <D extends string>(
			rows: Groups<D>,
			name: (dimensions: Row<D>["dimensions"]) => string,
		) => sharesOf(rows.map(({ count, dimensions }) => ({ count, name: name(dimensions) })));
		const hosts = new Set<string>(HOSTS.all);
		const { from, to } = spanOf(question, now);
		return {
			requests: zone.total[0]?.count ?? 0,
			visits: account.times.reduce((sum, row) => sum + row.sum.visits, 0),
			views: account.times.reduce((sum, { count }) => sum + count, 0),
			bytes: zone.total[0]?.sum.edgeResponseBytes ?? 0,
			points: pointsOf(from, to, isHourly, timesOf(zone.times), timesOf(account.times)),
			visitors: visitorsOf(zone.who, zone.hours),
			isPartial: zone.who.length === MOST_VISITORS || zone.hours.length === MOST_HOURS,
			own,
			pages: by(account.pages, ({ requestHost, requestPath }) => `${requestHost}${requestPath}`),
			// From one page of the site to the next is no arrival.
			referrers: by(
				account.referrers.filter(({ dimensions }) => !hosts.has(dimensions.refererHost)),
				({ refererHost }) => refererHost,
			),
			countries: by(account.countries, ({ countryName }) => countryName),
			systems: by(account.systems, ({ userAgentOS }) => userAgentOS),
			browsers: by(account.browsers, ({ userAgentBrowser }) => userAgentBrowser),
		};
	};

	/** What one address did, the latest first. */
	const steps = async (
		question: Question,
		ip: string,
		now = new Date(),
	): Promise<readonly Step[]> => {
		const { requests } = filtersOf(question, now, own);
		const { zone } = (await ask(
			`query ($zone: string!, $requests: ${REQUESTS}) { viewer { zones(filter: { zoneTag: $zone }) {
				steps: httpRequestsAdaptiveGroups(limit: 300, orderBy: [datetime_DESC], filter: $requests) { count dimensions { datetime clientRequestHTTPHost clientRequestPath edgeResponseStatus userAgent } }
			} } }`,
			{ requests: { ...requests, clientIP: ip } },
		)) as {
			readonly zone: {
				readonly steps: readonly (Row<
					"datetime" | "clientRequestHTTPHost" | "clientRequestPath" | "userAgent"
				> & { readonly dimensions: { readonly edgeResponseStatus: number } })[];
			};
		};
		return zone.steps.map(({ count, dimensions }) => ({
			at: dimensions.datetime,
			host: dimensions.clientRequestHTTPHost,
			path: dimensions.clientRequestPath,
			status: dimensions.edgeResponseStatus,
			agent: dimensions.userAgent,
			count,
		}));
	};

	const health = async (question: Question, now = new Date()): Promise<Health> => {
		const { requests, vitals, workers } = filtersOf(question, now, own);
		interface Quantiles {
			readonly largestContentfulPaintP75: number;
			readonly interactionToNextPaintP75: number;
			readonly firstContentfulPaintP75: number;
			readonly timeToFirstByteP75: number;
			readonly cumulativeLayoutShiftP75: number;
		}
		interface Status {
			readonly dimensions: { readonly edgeResponseStatus: number };
		}
		const { zone, account } = (await ask(
			`query ($zone: string!, $account: string!, $requests: ${REQUESTS}, $bad: ${REQUESTS}, $vitals: ${VITALS}, $workers: ${INVOCATIONS}) { viewer {
				zones(filter: { zoneTag: $zone }) {
					statuses: httpRequestsAdaptiveGroups(limit: 50, orderBy: [count_DESC], filter: $requests) { count dimensions { edgeResponseStatus } }
					broken: httpRequestsAdaptiveGroups(limit: 100, orderBy: [count_DESC], filter: $bad) { count dimensions { clientRequestHTTPHost clientRequestPath edgeResponseStatus } }
				}
				accounts(filter: { accountTag: $account }) {
					speeds: rumWebVitalsEventsAdaptiveGroups(limit: 10, filter: $vitals) { count quantiles { largestContentfulPaintP75 interactionToNextPaintP75 firstContentfulPaintP75 timeToFirstByteP75 cumulativeLayoutShiftP75 } dimensions { requestHost } }
					workers: workersInvocationsAdaptive(limit: 10, filter: $workers) { sum { requests errors } quantiles { cpuTimeP50 } dimensions { scriptName } }
				}
			} }`,
			{ requests, bad: { ...requests, edgeResponseStatus_geq: 400 }, vitals, workers },
		)) as {
			readonly zone: {
				readonly statuses: readonly (Row<never> & Status)[];
				readonly broken: readonly (Row<"clientRequestHTTPHost" | "clientRequestPath"> & Status)[];
			};
			readonly account: {
				readonly speeds: readonly (Row<"requestHost"> & { readonly quantiles: Quantiles })[];
				readonly workers: readonly (Omit<Row<"scriptName", "requests" | "errors">, "count"> & {
					readonly quantiles: { readonly cpuTimeP50: number };
				})[];
			};
		};
		return {
			speeds: account.speeds.map(({ count, quantiles, dimensions }) => ({
				host: dimensions.requestHost,
				samples: count,
				lcp: quantiles.largestContentfulPaintP75 / 1000,
				inp: quantiles.interactionToNextPaintP75 / 1000,
				fcp: quantiles.firstContentfulPaintP75 / 1000,
				ttfb: quantiles.timeToFirstByteP75 / 1000,
				cls: quantiles.cumulativeLayoutShiftP75,
			})),
			workers: account.workers
				.filter(({ dimensions }) => WORKERS.includes(dimensions.scriptName))
				.map(({ sum, quantiles, dimensions }) => ({
					name: dimensions.scriptName,
					requests: sum.requests,
					errors: sum.errors,
					cpu: quantiles.cpuTimeP50 / 1000,
				})),
			statuses: sharesOf(
				zone.statuses.map(({ count, dimensions }) => ({
					count,
					name: String(dimensions.edgeResponseStatus),
				})),
			),
			broken: zone.broken.map(({ count, dimensions }) => ({
				host: dimensions.clientRequestHTTPHost,
				path: dimensions.clientRequestPath,
				status: dimensions.edgeResponseStatus,
				count,
			})),
		};
	};

	const search = async (question: Question, now = new Date()): Promise<Search> => {
		const { requests, views } = filtersOf(question, now, own);
		const { zone, account } = (await ask(
			`query ($zone: string!, $account: string!, $crawls: ${REQUESTS}, $views: ${VIEWS}) { viewer {
				zones(filter: { zoneTag: $zone }) {
					crawls: httpRequestsAdaptiveGroups(limit: 2000, orderBy: [count_DESC], filter: $crawls) { count dimensions { userAgent verifiedBotCategory clientRequestHTTPHost clientRequestPath date } }
				}
				accounts(filter: { accountTag: $account }) {
					referrers: rumPageloadEventsAdaptiveGroups(limit: 100, orderBy: [count_DESC], filter: $views) { count dimensions { refererHost } }
				}
			} }`,
			{
				crawls: { ...requests, verifiedBotCategory_neq: "" },
				views,
			},
		)) as {
			readonly zone: { readonly crawls: readonly CrawlRow[] };
			readonly account: { readonly referrers: readonly Row<"refererHost">[] };
		};
		return {
			crawlers: crawlersOf(zone.crawls),
			engines: sharesOf(
				account.referrers
					.map(({ count, dimensions }) => ({ count, name: dimensions.refererHost }))
					.filter(({ name }) => isEngine(name)),
			),
		};
	};

	return { traffic, steps, health, search };
};
