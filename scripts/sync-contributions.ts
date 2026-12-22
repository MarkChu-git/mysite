/** `GITHUB_TOKEN=… bun scripts/sync-contributions.ts` */
import { sync } from "./lib/contributions.ts";

const token = process.env["GITHUB_TOKEN"];
if (token === undefined || token === "") {
	console.error("GITHUB_TOKEN is not set");
	process.exit(2);
}
console.log(await sync(token));
