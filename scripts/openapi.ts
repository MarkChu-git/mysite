/**
 * Writes the public description of the API, or with `--check` fails if the written one is out of
 * date. `openapi.json` is in the repository so that a change to the contract shows in a review.
 */
import { readFile, writeFile } from "node:fs/promises";

import { OpenApi } from "effect/http-api";

import { Api } from "../src/server/contract.ts";

const FILE = "openapi.json";
const written = `${JSON.stringify(OpenApi.fromApi(Api), undefined, "\t")}\n`;

if (process.argv.includes("--check")) {
	if ((await readFile(FILE, "utf8")) !== written) {
		console.error(`${FILE} does not match src/server/contract.ts. Run: bun run openapi`);
		process.exit(1);
	}
	console.log(`${FILE} is up to date`);
} else {
	await writeFile(FILE, written);
}
