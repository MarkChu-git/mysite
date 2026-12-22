/** The checks that this repository brings itself. */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

import { parse, sync } from "../../scripts/lib/contributions.ts";
import { findDangers, findGaps, findRewritten } from "../../scripts/lib/migrations.ts";
import { compare, read } from "../../scripts/lib/scenarios.ts";

let folder: string;

beforeEach(() => {
	folder = mkdtempSync(path.join(tmpdir(), "gates-"));
});

afterEach(() => {
	rmSync(folder, { recursive: true });
});

const put = (file: string, text: string): void => {
	mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
	writeFileSync(path.join(folder, file), text);
};

describe("scenarios", () => {
	const spec = "#### Scenario: PIPE-01 one\n\n#### Scenario: PIPE-02 two\n";

	it("SHIP-02 finds a scenario without a test", () => {
		expect(compare([spec], ['it("PIPE-01 works")'])).toStrictEqual({
			scenarios: ["PIPE-01", "PIPE-02"],
			untested: ["PIPE-02"],
			unknown: [],
			repeated: [],
		});
	});

	it("SHIP-02 accepts several scenarios in one title", () => {
		expect(compare([spec], ['it("PIPE-01 PIPE-02 work")']).untested).toStrictEqual([]);
	});

	it("finds a test for a scenario that was never specified, but leaves other codes alone", () => {
		// In two parts, or this file would name it.
		const stray = ["PIPE", "99"].join("-");
		expect(compare([spec], [`PIPE-01 PIPE-02 ${stray} UTF-16`]).unknown).toStrictEqual([stray]);
	});

	it("finds two scenarios with one number", () => {
		expect(compare([spec, spec], []).repeated).toStrictEqual(["PIPE-01", "PIPE-02"]);
	});

	it("needs the number in a heading, and nothing before it", () => {
		expect(
			compare(["See Scenario: PIPE-01", " #### Scenario: PIPE-02 x"], []).scenarios,
		).toStrictEqual([]);
	});

	it("reads settled and open specifications, but not those in the archive", () => {
		put("openspec/specs/a/spec.md", "#### Scenario: PIPE-01 a\n");
		put("openspec/changes/b/specs/b/spec.md", "#### Scenario: PIPE-02 b\n");
		put("openspec/changes/archive/c/specs/c/spec.md", "#### Scenario: PIPE-03 c\n");
		put("tests/unit/a.test.ts", "PIPE-01");
		put("tests/e2e/b.spec.ts", "PIPE-02");
		put("tests/model/c.system.ts", "PIPE-04");
		put("tests/unit/notes.md", "PIPE-05");
		expect(read(folder)).toStrictEqual({
			scenarios: ["PIPE-01", "PIPE-02"],
			untested: [],
			unknown: ["PIPE-04"],
			repeated: [],
		});
	});

	it("SHIP-02 every scenario of this site has a test", () => {
		const { scenarios, ...problems } = read(process.cwd());
		expect(scenarios.length).toBeGreaterThan(60);
		expect(problems).toStrictEqual({ untested: [], unknown: [], repeated: [] });
	});
});

describe("migrations", () => {
	it.each([
		["DROP TABLE visit;", "removes something"],
		["drop index visit_day;", "removes something"],
		["DROP VIEW v;", "removes something"],
		["DROP TRIGGER t;", "removes something"],
		["ALTER TABLE visit DROP COLUMN nm;", "removes something"],
		["ALTER TABLE visit RENAME TO visits;", "renames something"],
		["ALTER TABLE visit RENAME COLUMN nm TO wavelength;", "renames something"],
		["DELETE FROM salt;", "deletes data"],
		["UPDATE spectrum SET count = 0;", "rewrites every row"],
		["ALTER TABLE visit ADD COLUMN place TEXT NOT NULL;", "adds a required column"],
		["ALTER TABLE visit ADD place TEXT NOT NULL;", "adds a required column"],
		["CREATE UNIQUE INDEX one ON visit (day);", "can fail on data"],
		["DROP/* the old */TABLE visit;", "removes something"],
		["PRAGMA foreign_keys = OFF;", "changes how the database works"],
		["CREATE TABLE a (b TEXT);\nDROP\n  TABLE visit;", "removes something"],
	])("SHIP-06 refuses %j", (sql, why) => {
		const dangers = findDangers(sql);
		expect(dangers).toHaveLength(1);
		expect(dangers[0]).toContain(why);
	});

	it.each([
		"CREATE TABLE a (b TEXT NOT NULL);",
		"ALTER TABLE visit ADD COLUMN place TEXT;",
		"ALTER TABLE visit ADD COLUMN place TEXT NOT NULL DEFAULT '';",
		"CREATE INDEX visit_nm ON visit (nm);",
		"UPDATE spectrum SET count = 0 WHERE nm = 400;",
		"-- We could DROP TABLE visit; but do not.\nCREATE TABLE a (b TEXT);",
		"/* DROP TABLE visit */ CREATE TABLE a (b TEXT);",
		"-- reviewed: the table was never used\nDROP TABLE old;",
		"--reviewed:unused\nDROP TABLE old;",
		"--  Reviewed:  unused\nDROP TABLE old;",
		"",
	])("SHIP-06 accepts %j", (sql) => {
		expect(findDangers(sql)).toStrictEqual([]);
	});

	it("SHIP-06 wants a reason, and only for the statement below it", () => {
		expect(findDangers("-- reviewed:\nDROP TABLE old;")).toHaveLength(1);
		expect(findDangers("-- reviewed: fine\nDROP TABLE old;\nDROP TABLE visit;")).toHaveLength(1);
	});

	it("says which statement, on one line and not at length", () => {
		expect(findDangers(`-- old\nDROP\n\tTABLE ${"x".repeat(100)};`)[0]).toBe(
			`removes something that running code may use: DROP TABLE ${"x".repeat(69)}`,
		);
	});

	it("wants numbers without gaps", () => {
		expect(findGaps(["0002_b.sql", "0001_a.sql"])).toStrictEqual([]);
		expect(findGaps(["0001_a.sql", "0003_c.sql"])).toStrictEqual(["0003_c.sql is out of order"]);
		expect(findGaps(["0001_a.sql", "0001_b.sql"])).toStrictEqual(["0001_b.sql is out of order"]);
	});

	it("SHIP-06 refuses a change to a migration that is already released", () => {
		const git = (...args: readonly string[]) =>
			execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], {
				cwd: folder,
				encoding: "utf8",
			});
		git("init", "-q");
		put("migrations/0001_a.sql", "CREATE TABLE a (b TEXT);\n");
		put("migrations/0002_b.sql", "CREATE TABLE b (b TEXT);\n");
		put("other.txt", "1");
		git("add", ".");
		git("-c", "commit.gpgsign=false", "commit", "-qm", "base");
		const base = git("rev-parse", "HEAD").trim();
		put("migrations/0003_c.sql", "CREATE TABLE c (b TEXT);\n");
		put("other.txt", "2");
		git("add", ".");
		expect(findRewritten(folder, base)).toStrictEqual([]);
		put("migrations/0001_a.sql", "CREATE TABLE a (b INTEGER);\n");
		rmSync(path.join(folder, "migrations/0002_b.sql"));
		expect(findRewritten(folder, base)).toStrictEqual([
			"migrations/0001_a.sql is already released and may not change",
			"migrations/0002_b.sql is already released and may not change",
		]);
	});
});

describe("contributions from GitHub", () => {
	const OLD = '{"old":true}\n';
	const answer = (days: readonly number[], total: number) => ({
		data: {
			user: {
				contributionsCollection: {
					contributionCalendar: {
						totalContributions: total,
						weeks: [
							{
								contributionDays: days.map((contributionCount, index) => ({
									contributionCount,
									date: new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10),
								})),
							},
						],
					},
				},
			},
		},
	});
	const YEAR = Array.from({ length: 366 }, (_, index) => index % 3);
	const TOTAL = YEAR.reduce((a, b) => a + b, 0);
	const respond =
		(body: unknown, status = 200) =>
		() =>
			Promise.resolve(Response.json(body, { status }));
	const file = () => path.join(folder, "data.json");

	beforeEach(() => {
		put("data.json", OLD);
	});

	it("GRAIN-03 replaces the file with data that adds up", async () => {
		await expect(sync("t", file(), respond(answer(YEAR, TOTAL)))).resolves.toBe("changed");
		expect(JSON.parse(readFileSync(file(), "utf8"))).toStrictEqual({
			from: "2026-01-01",
			total: TOTAL,
			days: YEAR,
		});
		await expect(sync("t", file(), respond(answer(YEAR, TOTAL)))).resolves.toBe("same");
	});

	it.each([
		["a total that does not add up", answer(YEAR, TOTAL + 1), 200, "add up"],
		["half a year", answer(YEAR.slice(0, 180), 180), 200, "about a year"],
		["no days", answer([], 0), 200, "no days"],
		[
			"an error in the answer",
			{ errors: [{ message: "Bad" }, { message: "query" }] },
			200,
			"Bad; query",
		],
		["an unknown user", { data: { user: null } }, 200, "no such user"],
		["a refusal", {}, 401, "401"],
	])("GRAIN-03 keeps the old file after %s", async (_, body, status, why) => {
		await expect(sync("t", file(), respond(body, status))).rejects.toThrow(why);
		expect(readFileSync(file(), "utf8")).toBe(OLD);
	});

	it("sends the token to GitHub and nowhere else", async () => {
		const asked: { url: string; init: RequestInit }[] = [];
		await sync("secret", file(), (url, init) => {
			asked.push({ url, init });
			return Promise.resolve(Response.json(answer(YEAR, TOTAL)));
		});
		expect(asked).toHaveLength(1);
		expect(asked[0]?.url).toBe("https://api.github.com/graphql");
		expect(asked[0]?.init).toMatchObject({
			method: "POST",
			headers: { authorization: "bearer secret", "user-agent": "homepage-sync" },
		});
		expect(asked[0]?.init.body).toContain('"login":"MarkChu-git"');
		expect(asked[0]?.init.body).toContain("contributionDays { date contributionCount }");
	});

	it("joins the weeks in order", () => {
		const both = answer(YEAR, TOTAL);
		const calendar = both.data.user.contributionsCollection.contributionCalendar;
		const days = calendar.weeks[0]!.contributionDays;
		calendar.weeks = [{ contributionDays: days.slice(0, 7) }, { contributionDays: days.slice(7) }];
		expect(parse(both).days).toStrictEqual(YEAR);
	});
});
