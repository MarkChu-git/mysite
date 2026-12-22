/**
 * Keeps migrations safe for a site that is already running.
 *
 * During a rollout the old code meets the new schema, and D1 cannot undo a migration. So a
 * migration may add, and may not remove, rename or rewrite. One that has been released may not
 * change at all. The linters for this read PostgreSQL only, or need an account, which is why this
 * one exists.
 */
import { execFileSync } from "node:child_process";
import { globSync, readFileSync } from "node:fs";
import path from "node:path";

const DANGEROUS = [
	[
		/\bDROP\s+(?:TABLE|COLUMN|INDEX|VIEW|TRIGGER)\b/iu,
		"removes something that running code may use",
	],
	[/\bRENAME\b/iu, "renames something that running code may use"],
	[/\bDELETE\s+FROM\b/iu, "deletes data"],
	[/\bUPDATE\s+\w+\s+SET\b(?![^;]*\bWHERE\b)/iu, "rewrites every row"],
	[
		/\bADD\s+(?:COLUMN\s+)?(?!COLUMN\b)\w+\b(?=[^;]*\bNOT\s+NULL\b)(?![^;]*\bDEFAULT\b)/iu,
		"adds a required column without a default",
	],
	[/\bCREATE\s+UNIQUE\s+INDEX\b/iu, "can fail on data that is already there"],
	[/\bPRAGMA\b/iu, "changes how the database works"],
] as const;

/** A person has looked at the statement below and says why it is safe. */
const REVIEWED = /--[^\S\n]*reviewed:[^\S\n]*\S/iu;

export const findDangers = (sql: string): readonly string[] =>
	sql.split(";").flatMap((statement) => {
		const code = statement.replaceAll(/--[^\n]*|\/\*[\s\S]*?\*\//gu, " ").trim();
		return REVIEWED.test(statement)
			? []
			: DANGEROUS.filter(([pattern]) => pattern.test(code)).map(
					([, why]) => `${why}: ${code.replaceAll(/\s+/gu, " ").slice(0, 80)}`,
				);
	});

/** Numbers have to run 0001, 0002 and so on, because that is the order in which they are applied. */
export const findGaps = (names: readonly string[]): readonly string[] =>
	names
		.toSorted()
		.filter((name, index) => !name.startsWith(`${String(index + 1).padStart(4, "0")}_`))
		.map((name) => `${name} is out of order`);

/** Released migrations that are gone or different now. `base` is a commit on the main branch. */
export const findRewritten = (root: string, base: string): readonly string[] =>
	execFileSync("git", ["diff", "--name-status", "--no-renames", base, "--", "migrations"], {
		cwd: root,
		encoding: "utf8",
	})
		.split("\n")
		.filter((line) => line !== "" && !line.startsWith("A"))
		.map((line) => `${line.split("\t")[1] ?? line} is already released and may not change`);

if (process.argv[1] === import.meta.filename) {
	const files = globSync("migrations/*.sql");
	const base = process.env["BASE_SHA"];
	const problems = [
		...findGaps(files.map((file) => path.basename(file))),
		...files.flatMap((file) =>
			findDangers(readFileSync(file, "utf8")).map((danger) => `${file} ${danger}`),
		),
		...(base === undefined || base === "" ? [] : findRewritten(process.cwd(), base)),
	];
	for (const problem of problems) {
		console.error(problem);
	}
	if (files.length === 0 || problems.length > 0) {
		process.exit(1);
	}
	console.log(`${files.length} migrations, all safe while the old version runs`);
}
