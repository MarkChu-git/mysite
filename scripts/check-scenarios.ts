/** Stops a scenario without a test, and a test for a scenario that does not exist. */
import { read } from "./lib/scenarios.ts";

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
