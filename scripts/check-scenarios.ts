/** Every scenario in the specifications needs at least one test that names it. */
import { globSync, readFileSync } from "node:fs";
import path from "node:path";

const SCENARIO = /^#### Scenario: ([A-Z]+-\d{2})\b/gmu;
const NAMED = /\b[A-Z]{3,}-\d{2}\b/gu;

export interface Coverage {
	readonly scenarios: readonly string[];
	/** In the specifications, but in no test. */
	readonly untested: readonly string[];
	/** In a test, but in no specification. */
	readonly unknown: readonly string[];
	readonly repeated: readonly string[];
}

export const compare = (specs: readonly string[], tests: readonly string[]): Coverage => {
	const scenarios = specs.flatMap((text) => [...text.matchAll(SCENARIO)].map(([, id = ""]) => id));
	const known = new Set(scenarios);
	const families = new Set(scenarios.map((id) => id.split("-")[0]));
	const named = new Set(tests.flatMap((text) => [...text.matchAll(NAMED)].map(([id]) => id)));
	return {
		scenarios,
		untested: [...known].filter((id) => !named.has(id)),
		unknown: [...named].filter((id) => families.has(id.split("-")[0]) && !known.has(id)),
		repeated: scenarios.filter((id, index) => scenarios.indexOf(id) !== index),
	};
};

/** Reads all specifications, both the settled ones and those of open changes, and all tests. */
export const read = (root: string): Coverage => {
	const contents = (pattern: string) =>
		globSync(pattern, { cwd: root }).map((file) => readFileSync(path.join(root, file), "utf8"));
	return compare(
		[
			...contents("openspec/specs/**/spec.md"),
			...contents("openspec/changes/!(archive)/specs/**/spec.md"),
		],
		contents("tests/**/*.{test,spec,system}.ts"),
	);
};

if (process.argv[1] === import.meta.filename) {
	const { scenarios, untested, unknown, repeated } = read(process.cwd());
	for (const [ids, what] of [
		[untested, "has no test"],
		[unknown, "is named by a test but not specified"],
		[repeated, "is specified twice"],
	] as const) {
		for (const id of ids) {
			console.error(`${id} ${what}`);
		}
	}
	if (scenarios.length === 0 || untested.length + unknown.length + repeated.length > 0) {
		process.exit(1);
	}
	console.log(`${scenarios.length} scenarios, each with a test`);
}
