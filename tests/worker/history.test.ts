import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import snapshot from "#data/contributions.json";

import { app, ask, blog, empty, migrate, read, rows } from "./setup.ts";

beforeAll(migrate);

beforeEach(empty);

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

interface Asked {
	readonly url: string;
	readonly authorization: string | undefined;
	readonly body: { readonly query: string; readonly variables: unknown };
}

/** GitHub, with two years of days. `change` is what it says instead. */
const github = (change: (question: number) => Response | undefined = () => {}) => {
	const asked: Asked[] = [];
	const world = blog((url, request) => {
		const { body } = request;
		asked.push({
			url,
			authorization: request.headers["authorization"],
			body: JSON.parse(
				body._tag === "Uint8Array" ? new TextDecoder().decode(body.body) : "null",
			) as Asked["body"],
		});
		const calendar = (total: number, days: readonly object[]) => ({
			contributionCalendar: { totalContributions: total, weeks: [{ contributionDays: days }] },
		});
		return (
			change(asked.length) ??
			Response.json({
				data: {
					user: asked.at(-1)!.body.query.includes("contributionYears")
						? { contributionsCollection: { contributionYears: [2026, 2025] } }
						: {
								y2026: calendar(4, [{ date: "2026-01-01", contributionCount: 4 }]),
								y2025: calendar(1, [{ date: "2025-12-31", contributionCount: 1 }]),
							},
				},
			})
		);
	});
	return { asked, blog: world };
};
const FRESH = { from: "2025-12-31", total: 5, days: [1, 4] };

describe("asking GitHub", () => {
	it("GRAIN-08 keeps every day in the database, and shows it", async () => {
		const world = github();
		const target = app({ ...world, GITHUB_TOKEN: "secret" });
		await target.tend();
		await expect(target.history()).resolves.toStrictEqual(FRESH);
		const response = await ask(target, "/api/history");
		expect(response.headers.get("cache-control")).toBe("public, max-age=60");
		await expect(response.json()).resolves.toStrictEqual(FRESH);
		// Another isolate has only the database.
		await expect(app().history()).resolves.toStrictEqual(FRESH);
	});

	it("GRAIN-08 sends the token to GitHub and nowhere else", async () => {
		const world = github();
		await app({ ...world, GITHUB_TOKEN: "secret" }).tend();
		expect(world.asked).toHaveLength(2);
		for (const { url, authorization, body } of world.asked) {
			expect(url).toBe("https://api.github.com/graphql");
			expect(authorization).toBe("Bearer secret");
			expect(body.variables).toStrictEqual({ login: "MarkChu-git" });
		}
	});

	it("GRAIN-08 asks nobody without a token, and shows the copy in the repository", async () => {
		const world = github();
		const target = app(world);
		await target.tend();
		expect(world.asked).toHaveLength(0);
		await expect(target.history()).resolves.toStrictEqual(snapshot);
	});

	it("GRAIN-08 replaces what it knew", async () => {
		await env.DB.prepare("INSERT INTO history VALUES (1, ?)").bind(JSON.stringify(snapshot)).run();
		await app({ ...github(), GITHUB_TOKEN: "secret" }).tend();
		await expect(rows("SELECT data FROM history")).resolves.toStrictEqual([
			{ data: JSON.stringify(FRESH) },
		]);
	});
});

describe("when something is wrong", () => {
	const OLD = { from: "2024-05-01", total: 3, days: [3] };

	it.each([
		["refuses the token", () => Response.json({}, { status: 401 })],
		["says nothing useful", () => Response.json({ errors: [{ message: "Bad query" }] })],
		[
			"gives a total that does not add up",
			(question: number) =>
				question === 1
					? undefined
					: Response.json({
							data: {
								user: {
									y2026: {
										contributionCalendar: {
											totalContributions: 9,
											weeks: [{ contributionDays: [{ date: "2026-01-01", contributionCount: 4 }] }],
										},
									},
								},
							},
						}),
		],
	])("GRAIN-03 keeps the old days when GitHub %s", async (_case, change) => {
		const error = vi.spyOn(console, "log").mockImplementation(() => {});
		await env.DB.prepare("INSERT INTO history VALUES (1, ?)").bind(JSON.stringify(OLD)).run();
		await env.DB.prepare("INSERT INTO salt VALUES ('2020-01-01', 'old')").run();
		const target = app({ ...github(change), GITHUB_TOKEN: "secret" });
		await target.tend();
		await expect(target.history()).resolves.toStrictEqual(OLD);
		expect(error.mock.calls.flat().join(" ")).toContain("GitHub did not answer");
		expect(error.mock.calls.flat().join(" ")).not.toContain("secret");
		// The rest of the work is done all the same.
		await expect(rows("SELECT * FROM salt")).resolves.toStrictEqual([]);
	});

	it("GRAIN-08 the page has its days even without a database", async () => {
		vi.spyOn(console, "log").mockImplementation(() => {});
		const DB = {
			prepare: () => {
				throw new Error("away");
			},
		} as unknown as D1Database;
		await expect(app({ DB }).history()).resolves.toStrictEqual(snapshot);
	});

	it("GRAIN-08 asks the database once a minute", async () => {
		const target = app();
		const save = (days: object) =>
			env.DB.prepare("INSERT OR REPLACE INTO history VALUES (1, ?)")
				.bind(JSON.stringify(days))
				.run();
		await save(OLD);
		await expect(read(ask(target, "/api/history"))).resolves.toStrictEqual(OLD);
		await save(FRESH);
		await expect(read(ask(target, "/api/history"))).resolves.toStrictEqual(OLD);
		vi.useFakeTimers({ now: Date.now() + 61_000, toFake: ["Date"] });
		await expect(read(ask(target, "/api/history"))).resolves.toStrictEqual(FRESH);
	});
});
