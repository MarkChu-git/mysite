/** The checks that this repository brings itself. */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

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
