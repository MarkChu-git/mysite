/** The rules of the pipeline itself. */
import { spawnSync } from "node:child_process";
import { globSync, readdirSync, readFileSync } from "node:fs";

import { describe, expect, it, test } from "vite-plus/test";
import { parse } from "yaml";

import { checkSite, rollout, type Tools } from "../../scripts/lib/rollout.ts";

interface Step {
	readonly uses?: string;
	readonly run?: string;
}
interface Job {
	readonly if?: string;
	readonly needs?: string | readonly string[];
	readonly steps?: readonly Step[];
	readonly permissions?: Record<string, string>;
	readonly "continue-on-error"?: boolean;
	readonly "timeout-minutes"?: number;
	readonly uses?: string;
}
interface Workflow {
	readonly on: Record<string, unknown>;
	readonly permissions?: Record<string, string>;
	readonly jobs: Record<string, Job>;
}

const FOLDER = ".github/workflows";
const workflows = new Map(
	readdirSync(FOLDER).map((file) => [
		file,
		parse(readFileSync(`${FOLDER}/${file}`, "utf8")) as Workflow,
	]),
);
const ci = workflows.get("ci.yml")!;

describe("the one result that counts", () => {
	const { passed, ...others } = ci.jobs;
	const script = passed!.steps![0]!.run!;
	const verdict = (results: Record<string, string>) =>
		spawnSync("bash", ["-e", "-o", "pipefail", "-c", script], {
			env: {
				...process.env,
				NEEDS: JSON.stringify(
					Object.fromEntries(Object.entries(results).map(([name, result]) => [name, { result }])),
				),
			},
		}).status;

	it("SHIP-01 waits for every other job, whatever happens to it", () => {
		expect(passed!.if).toBe("always()");
		expect([passed!.needs!].flat().toSorted()).toStrictEqual(Object.keys(others).toSorted());
	});

	it("SHIP-01 is good only when everything has passed", () => {
		expect(verdict({ a: "success", b: "success" })).toBe(0);
		for (const bad of ["failure", "cancelled", "skipped"]) {
			expect(verdict({ a: "success", b: bad }), bad).not.toBe(0);
		}
		expect(verdict({}), "no jobs").not.toBe(0);
	});

	it("no job may fail quietly, run for ever, or be left out", () => {
		for (const [name, job] of Object.entries(others)) {
			expect(job["continue-on-error"], name).toBeUndefined();
			expect(job["timeout-minutes"], name).toBeLessThanOrEqual(20);
			expect(job.if, name).toBeUndefined();
		}
	});
});

describe("every workflow", () => {
	it("names actions by their exact commit", () => {
		const uses = [...workflows.values()]
			.flatMap(({ jobs }) => Object.values(jobs))
			.flatMap((job) => [job.uses, ...(job.steps ?? []).map((step) => step.uses)])
			.filter((name) => name !== undefined);
		expect(uses.length).toBeGreaterThan(40);
		for (const name of uses) {
			expect(name).toMatch(/^\.\/|@[0-9a-f]{40}$/u);
		}
	});

	it("may write only where a job says so", () => {
		for (const [file, { permissions }] of workflows) {
			expect(Object.values(permissions ?? { all: "write" }), file).not.toContain("write");
		}
	});

	it("never runs with our secrets for a stranger's pull request", () => {
		for (const [file, { on }] of workflows) {
			expect(Object.keys(on), file).not.toContain("pull_request_target");
			expect(Object.keys(on), file).not.toContain("workflow_run");
		}
	});

	it("SHIP-05 leaves Cloudflare alone until it is told otherwise", () => {
		for (const [file, { jobs }] of workflows) {
			for (const [name, job] of Object.entries(jobs)) {
				if (/CLOUDFLARE_API_TOKEN|vars\.SITE_URL/u.test(JSON.stringify(job))) {
					expect(job.if, `${file} ${name}`).toMatch(/vars\.(?:DEPLOY|PREVIEWS)_ENABLED == 'true'/u);
				}
			}
		}
		const release = workflows.get("release.yml")!;
		expect(release.jobs["deploy"]!.needs).toBe("ci");
		expect(JSON.stringify(ci)).not.toContain("secrets.");
	});
});

describe("a rollout", () => {
	const OLD = "old-id";
	const NEW = "new-id";
	const setUp = (failsAt?: number) => {
		const shares: Record<string, number>[] = [];
		const checked: string[] = [];
		const asked: string[] = [];
		const told: string[] = [];
		const answers = {
			deployments: {
				deployments: [{ versions: [{ version_id: OLD, percentage: 100 }] }],
			} as unknown,
			versions: [
				{ id: "other", annotations: { "workers/tag": "elsewhere" } },
				{ id: "untagged" },
				{ id: NEW, annotations: { "workers/tag": "sha" } },
			] as unknown,
		};
		const tools: Tools = {
			cf: (args) => {
				const [, what, action, ...rest] = args;
				asked.push(args.filter((arg) => !arg.startsWith("[")).join(" "));
				if (action === "create") {
					const versions = JSON.parse(rest.at(-1)!) as {
						version_id: string;
						percentage: number;
					}[];
					shares.push(Object.fromEntries(versions.map((v) => [v.version_id, v.percentage])));
					return Promise.resolve({});
				}
				return Promise.resolve(what === "deployments" ? answers.deployments : answers.versions);
			},
			check: (version) => {
				checked.push(version);
				return checked.length === failsAt ? Promise.reject(new Error("broken")) : Promise.resolve();
			},
			wait: () => Promise.resolve(),
			log: (text) => {
				told.push(text);
			},
		};
		return { shares, checked, asked, told, tools, answers };
	};

	it("goes to all visitors in three steps, each one checked", async () => {
		const { shares, checked, asked, told, tools } = setUp();
		await rollout("sha", tools);
		expect(shares).toStrictEqual([
			{ [NEW]: 10, [OLD]: 90 },
			{ [NEW]: 50, [OLD]: 50 },
			{ [NEW]: 100 },
		]);
		expect(checked).toStrictEqual([NEW, NEW, NEW]);
		const create = "workers deployments create --worker mysite --strategy percentage --versions";
		expect(asked).toStrictEqual([
			"workers deployments list --worker mysite",
			"workers versions list --worker mysite --per-page 10",
			create,
			create,
			create,
		]);
		expect(told).toStrictEqual([
			"10% of visitors get the new version",
			"50% of visitors get the new version",
			"100% of visitors get the new version",
		]);
	});

	it.each([1, 2, 3])("takes everyone back when check %i fails", async (step) => {
		const { shares, told, tools } = setUp(step);
		await expect(rollout("sha", tools)).rejects.toThrow("broken");
		expect(shares).toHaveLength(step + 1);
		expect(shares.at(-1)).toStrictEqual({ [OLD]: 100 });
		expect(told.at(-1)).toBe("The new version failed. Everyone is back on the old one.");
	});

	it.each([
		["deployments", {}],
		["deployments", { deployments: [{}] }],
		["deployments", { deployments: [{ versions: [{ percentage: 100 }] }] }],
		["versions", [{}]],
		["versions", [{ id: NEW, annotations: { "workers/tag": 1 } }]],
		["versions", [{ id: NEW, annotations: 1 }]],
	] as const)("moves nobody when the %s are not what we know: %j", async (what, answer) => {
		const { shares, tools, answers } = setUp();
		answers[what] = answer;
		// What the schema says, and not a crash further on.
		await expect(rollout("sha", tools)).rejects.toMatchObject({ _tag: "SchemaError" });
		expect(shares).toStrictEqual([]);
	});

	it("changes nothing without a version to go back to, or without the new one", async () => {
		const first = setUp();
		first.answers.deployments = { deployments: [] };
		await expect(rollout("sha", first.tools)).rejects.toThrow("by hand first");
		const second = setUp();
		await expect(rollout("unknown", second.tools)).rejects.toThrow("No uploaded version");
		expect([...first.shares, ...second.shares]).toStrictEqual([]);
	});

	it("goes back to the version that most visitors have", async () => {
		const { shares, tools, answers } = setUp(1);
		answers.deployments = {
			deployments: [
				{
					versions: [
						{ version_id: "tried", percentage: 10 },
						{ version_id: OLD, percentage: 90 },
					],
				},
			],
		};
		await expect(rollout("sha", tools)).rejects.toThrow("broken");
		expect(shares.at(-1)).toStrictEqual({ [OLD]: 100 });
	});

	it("checks the new version itself, on every kind of address", async () => {
		const asked: string[] = [];
		const page = '<html lang="zh-CN">Mark Chu {"status":"ok","total":1}';
		await checkSite("https://example.com", (url, init) => {
			asked.push(url.pathname);
			expect(init.headers).toStrictEqual({
				"Cloudflare-Workers-Version-Overrides": `mysite="${NEW}"`,
			});
			return Promise.resolve(new Response(page));
		})(NEW);
		expect(asked).toStrictEqual(["/", "/zh", "/api/health", "/api/spectrum"]);
		const broken = checkSite("https://example.com", () =>
			Promise.resolve(new Response(page, { status: 500 })),
		);
		await expect(broken(NEW)).rejects.toThrow("/ answered 500");
		const empty = checkSite("https://example.com", () => Promise.resolve(new Response("")));
		await expect(empty(NEW)).rejects.toThrow("without Mark Chu");
	});
});

describe("mutation tests", () => {
	it("SHIP-04 fail below 95 of 100, for the domain, the server and our own checks", () => {
		const { thresholds, mutate } = JSON.parse(
			readFileSync("config/stryker.config.json", "utf8"),
		) as { thresholds: { break: number }; mutate: readonly string[] };
		expect(thresholds.break).toBeGreaterThanOrEqual(95);
		expect(mutate).toContain("src/domain/*.ts");
		expect(ci.jobs["mutation"]!.steps!.some(({ run }) => run === "bun run test:mutation")).toBe(
			true,
		);
	});

	it("skip nothing in the code itself", () => {
		const found = spawnSync("git", ["grep", "-n", "Stryker disable", "--", "src", "scripts"]);
		expect(found.stdout.toString()).toBe("");
	});
});

test("no test is skipped or alone", () => {
	const files = globSync("tests/**/*.{test,spec}.ts").filter(
		(file) => !file.endsWith("gates/ci.test.ts"),
	);
	expect(files.length).toBeGreaterThan(15);
	for (const file of files) {
		expect(readFileSync(file, "utf8"), file).not.toMatch(
			/\b(?:it|test|describe)\.(?:skip|only|todo|fixme|fails)\(/u,
		);
	}
});
