/**
 * Tries a new version while nobody has it, moves everyone to it, and back again if it fails.
 *
 * Why this is not a tool from the shelf: `cf` uploads versions and shares out the visitors, but the
 * order of steps, the check between them and the way back are left to its caller.
 */
import { Schema } from "effect";

const WORKER = "mysite";
/**
 * Percent of visitors who get the new version, one step after another. The check asks for that
 * version by name, so it needs no visitors. There is nothing between none and all: each file of a
 * page is shared out anew, so everyone would get a page of one version and files of the other.
 */
const STEPS = [0, 100] as const;

const Versions = Schema.Array(
	Schema.Struct({
		id: Schema.String,
		annotations: Schema.optional(Schema.Struct({ "workers/tag": Schema.optional(Schema.String) })),
	}),
);
const Deployments = Schema.Struct({
	deployments: Schema.Array(
		Schema.Struct({
			versions: Schema.Array(
				Schema.Struct({ version_id: Schema.String, percentage: Schema.Number }),
			),
		}),
	),
});

export interface Tools {
	/** Runs `cf` and gives back the JSON that it prints. */
	readonly cf: (args: readonly string[]) => Promise<unknown>;
	/** Rejects when this version does not work. */
	readonly check: (version: string) => Promise<void>;
	readonly wait: () => Promise<void>;
	readonly log: (text: string) => void;
}

/** Gives the new version to everyone, or leaves everyone with the old one and rejects. */
export const rollout = async (tag: string, { cf, check, wait, log }: Tools): Promise<void> => {
	const share = (versions: readonly { version_id: string; percentage: number }[]) =>
		cf([
			"workers",
			"deployments",
			"create",
			"--worker",
			WORKER,
			"--strategy",
			"percentage",
			"--versions",
			JSON.stringify(versions),
		]);
	const { deployments } = Schema.decodeUnknownSync(Deployments)(
		await cf(["workers", "deployments", "list", "--worker", WORKER]),
	);
	const old = deployments[0]?.versions.toSorted((a, b) => b.percentage - a.percentage)[0]
		?.version_id;
	if (old === undefined) {
		throw new Error("There is no version to go back to. Deploy once by hand first.");
	}
	const versions = Schema.decodeUnknownSync(Versions)(
		await cf(["workers", "versions", "list", "--worker", WORKER, "--per-page", "10"]),
	);
	const next = versions.find(({ annotations }) => annotations?.["workers/tag"] === tag)?.id;
	if (next === undefined) {
		throw new Error(`No uploaded version has the tag ${tag}`);
	}
	try {
		for (const percentage of STEPS) {
			await share(
				percentage === 100
					? [{ version_id: next, percentage }]
					: [
							{ version_id: next, percentage },
							{ version_id: old, percentage: 100 - percentage },
						],
			);
			log(`${percentage}% of visitors get the new version`);
			await wait();
			await check(next);
		}
	} catch (error) {
		await share([{ version_id: old, percentage: 100 }]);
		log("The new version failed. Everyone is back on the old one.");
		throw error;
	}
};

/** Asks one version of the site for what every visitor needs. */
export const checkSite =
	(site: string, request: (url: URL, init: RequestInit) => Promise<Response> = fetch) =>
	async (version: string): Promise<void> => {
		const headers = { "Cloudflare-Workers-Version-Overrides": `${WORKER}="${version}"` };
		for (const [path, text] of [
			["/", "Mark Chu"],
			["/zh", 'lang="zh'],
			["/api/health", '"ok"'],
			["/api/spectrum", '"total"'],
		] as const) {
			const response = await request(new URL(path, site), {
				headers,
				signal: AbortSignal.timeout(10_000),
			});
			const body = await response.text();
			if (!response.ok || !body.includes(text)) {
				throw new Error(`${path} answered ${response.status} without ${text}`);
			}
		}
	};
