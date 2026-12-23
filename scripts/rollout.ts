/** `SITE_URL=… VERSION_TAG=… bun scripts/rollout.ts` */
import { execFileSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

import { checkSite, rollout } from "./lib/rollout.ts";

const { SITE_URL: site, VERSION_TAG: tag } = process.env;
if (site === undefined || tag === undefined) {
	throw new Error("SITE_URL and VERSION_TAG are needed");
}
await rollout(tag, {
	cf: (args) => new Response(execFileSync("node_modules/.bin/cf", args)).json(),
	check: checkSite(site),
	wait: async () => {
		await sleep(60_000);
	},
	log: (text) => {
		console.log(text);
	},
});
