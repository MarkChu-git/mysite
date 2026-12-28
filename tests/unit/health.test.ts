/** What the health page of the admin says about the numbers of Cloudflare. */
import { describe, expect, it } from "vite-plus/test";

import {
	alertsOf,
	ANSWERS,
	answerOf,
	causeOf,
	failuresOf,
	toneOf,
	type Broken,
	type Health,
	type Metric,
	type Speed,
	type Worker,
} from "#/domain/admin.ts";

const HEALTH: Health = { speeds: [], workers: [], flow: [], broken: [] };
const FAST: Speed = {
	host: "markos.cat",
	samples: 50,
	lcp: 1,
	inp: 1,
	fcp: 1,
	ttfb: 1,
	cls: 0,
	grades: {
		lcp: [50, 0, 0],
		inp: [50, 0, 0],
		fcp: [50, 0, 0],
		ttfb: [50, 0, 0],
		cls: [50, 0, 0],
	},
};
const worker = (name: string, requests: number, errors: number): Worker => ({
	name,
	requests,
	errors,
	cpu: 2,
	runs: [],
});
const failed = (path: string, count = 1, status = 404, host = "markos.cat"): Broken => ({
	host,
	path,
	status,
	count,
});

describe("ADMIN-10 how fast the pages are", () => {
	it.each<[Metric, number, number]>([
		["lcp", 2500, 4000],
		["inp", 200, 500],
		["fcp", 1800, 3000],
		["ttfb", 800, 1800],
		["cls", 0.1, 0.25],
	])("judges %s by the limits of Google", (metric, good, poor) => {
		expect(toneOf(metric, good)).toBe("good");
		expect(toneOf(metric, good + 0.01)).toBe("fair");
		expect(toneOf(metric, poor)).toBe("fair");
		expect(toneOf(metric, poor + 0.01)).toBe("poor");
	});

	it("does not praise what nobody measured", () => {
		expect(toneOf("inp", 0)).toBeUndefined();
		expect(toneOf("cls", 0)).toBe("good");
	});
});

describe("ADMIN-13 what the server answered", () => {
	it.each([
		// Such as a connection that stays open. Nothing about it went wrong.
		[101, "2xx"],
		[200, "2xx"],
		[299, "2xx"],
		[300, "3xx"],
		[304, "3xx"],
		[400, "4xx"],
		// Cloudflare's own: the visitor left, or it did not reach the server.
		[499, "4xx"],
		[500, "5xx"],
		[530, "5xx"],
	])("counts %i as %s, which has its place on the page", (status, name) => {
		expect(answerOf(status)).toBe(name);
		expect(ANSWERS).toContain(name);
	});
});

describe("ADMIN-11 why an address failed", () => {
	it.each([
		"/.env",
		"/.git/config",
		"/api/.env.production",
		"/blog/wp-login.php",
		"/wp-admin/setup-config.php",
		"/wp-content",
		"/index.PHP",
		"/xmlrpc.php",
		"/.well-known/shell.php",
		"/.aws/credentials",
		"/cgi-bin/luci",
		"/vendor/phpunit/src",
		"/actuator/health",
		"/server-status",
		"/backup.zip",
		"/dump.sql",
		"/config.json",
	])("knows %s as a scan", (path) => {
		expect(causeOf({ path, status: 404 })).toBe("probe");
	});

	it.each([
		"/zh/pages/about",
		"/zh/posts/php-is-fine",
		"/environment",
		"/posts/how-to-config",
		"/files/slides.zip",
		"/share/en-orange.jpg",
	])("knows %s as a page that is missing", (path) => {
		expect(causeOf({ path, status: 404 })).toBe("fault");
	});

	it.each(["/favicon.ico", "/apple-touch-icon-precomposed.png", "/.well-known/traffic-advice"])(
		"knows %s as a habit of browsers",
		(path) => {
			expect(causeOf({ path, status: 404 })).toBe("habit");
		},
	);

	it("takes the blame when the server breaks, even for a scan", () => {
		expect(causeOf({ path: "/wp-login.php", status: 500 })).toBe("fault");
	});

	it("puts what is really broken first, and the most frequent of that", () => {
		const rows = failuresOf([
			failed("/.env", 900),
			failed("/favicon.ico", 50),
			failed("/zh/a", 2),
			failed("/zh/b", 3),
			failed("/api/spectrum", 70, 429),
		]);
		expect(rows.map(({ path, cause }) => [path, cause])).toStrictEqual([
			["/zh/b", "fault"],
			["/zh/a", "fault"],
			["/api/spectrum", "refusal"],
			["/favicon.ico", "habit"],
			["/.env", "probe"],
		]);
	});
});

describe("ADMIN-12 what needs attention", () => {
	it("is quiet when all is well", () => {
		expect(
			alertsOf({
				...HEALTH,
				speeds: [FAST],
				workers: [worker("mysite", 100_000, 9)],
				broken: [failed("/.env", 5000), failed("/favicon.ico", 400), failed("/zh/a", 9)],
			}),
		).toStrictEqual([]);
	});

	it("cannot miss a worker that fails over and over", () => {
		expect(
			alertsOf({
				...HEALTH,
				workers: [worker("mysite", 100_000, 10), worker("blog", 2800, 1400)],
			}),
		).toStrictEqual([
			{ kind: "worker", tone: "poor", name: "blog", count: 1400, rate: 0.5 },
			{ kind: "worker", tone: "fair", name: "mysite", count: 10, rate: 0.0001 },
		]);
	});

	it("is alarmed by few errors when there are few runs", () => {
		expect(alertsOf({ ...HEALTH, workers: [worker("blog", 0, 12)] })).toMatchObject([
			{ tone: "poor", rate: 12 },
		]);
	});

	it("names the dead links that people run into, and no scans or refusals", () => {
		const alerts = alertsOf({
			...HEALTH,
			broken: [
				failed("/.git/config", 3000),
				failed("/api/spectrum", 700, 429),
				failed("/zh/pages/about", 640, 404, "blog.markos.cat"),
				...["a", "b", "c", "d", "e"].map((name) => failed(`/${name}`, 20, 410)),
			],
		});
		expect(alerts).toHaveLength(5);
		expect(alerts.slice(0, 2)).toStrictEqual([
			{
				kind: "link",
				tone: "poor",
				name: "blog.markos.cat/zh/pages/about",
				count: 640,
				status: 404,
			},
			{ kind: "link", tone: "fair", name: "markos.cat/a", count: 20, status: 410 },
		]);
	});

	it("adds up the errors of a server, and names the worst address", () => {
		expect(
			alertsOf({
				...HEALTH,
				broken: [
					failed("/zh", 4, 500),
					failed("/", 7, 502),
					failed("/feed", 1, 500, "blog.markos.cat"),
				],
			}),
		).toStrictEqual([
			{ kind: "server", tone: "poor", name: "markos.cat", count: 11, path: "/" },
			{ kind: "server", tone: "fair", name: "blog.markos.cat", count: 1, path: "/feed" },
		]);
	});

	it("speaks of a slow page once enough people have seen it", () => {
		const slow = { ...FAST, lcp: 4200, fcp: 9000, cls: 0.3 };
		expect(alertsOf({ ...HEALTH, speeds: [slow] })).toStrictEqual([
			{ kind: "speed", tone: "fair", name: "markos.cat", metric: "lcp", value: 4200 },
			{ kind: "speed", tone: "fair", name: "markos.cat", metric: "cls", value: 0.3 },
		]);
		expect(alertsOf({ ...HEALTH, speeds: [{ ...slow, samples: 9 }] })).toStrictEqual([]);
	});
});
