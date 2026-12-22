/** Stops a migration that would break the version that is still running. */
import { globSync, readFileSync } from "node:fs";
import path from "node:path";

import { findDangers, findGaps, findRewritten } from "./lib/migrations.ts";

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
