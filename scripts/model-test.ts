/**
 * Drives the real API with Tear, then breaks the code in a copy and expects Tear to notice.
 *
 * Usage: bun scripts/model-test.ts [runs|faults]. `TEAR_RUNS` sets the runs per process.
 */
import { execFile } from "node:child_process";
import { symlinkSync } from "node:fs";
import { availableParallelism } from "node:os";
import path from "node:path";

import { inCopy, plant, ROOT, runAll } from "./formal/broken-copy.ts";

const PARTS = [
	"src",
	"data",
	"messages",
	"tests/model",
	"migrations",
	"tsconfig.json",
	"package.json",
];
const STORE = "src/server/spectrum-store.ts";
const RUNS = process.env["TEAR_RUNS"] ?? "10";

interface Fault {
	readonly name: string;
	readonly changes: readonly (readonly [from: string, to: string])[];
	/** Any of these rules may notice first. */
	readonly breaks: readonly string[];
}

const COUNT = "each-visitor-counts-once-a-day";

const FAULTS: readonly Fault[] = [
	{
		name: "visitors are forgotten a day too soon",
		changes: [["FROM visit WHERE day < ${yesterday}", "FROM visit WHERE day <= ${yesterday}"]],
		breaks: ["nobody-is-forgotten-too-soon"],
	},
	{
		name: "the old light is read before the batch, not in it",
		changes: [
			[
				"const results = yield* sql.batch([",
				"const [old] = yield* sql<{ nm: number }>`SELECT nm FROM visit WHERE visitor = ${visitor}`;\nconst results = yield* sql.batch([",
			],
			["(SELECT nm FROM visit WHERE visitor = ${visitor})", "${old?.nm ?? 0}"],
		],
		breaks: [COUNT, "every-request-succeeds"],
	},
	{
		name: "the second visitor of a day replaces the secret",
		changes: [["ON CONFLICT DO NOTHING", "ON CONFLICT (day) DO UPDATE SET value = excluded.value"]],
		breaks: [COUNT],
	},
	{
		name: "the light left before is not taken away",
		changes: [["SET count = count - 1", "SET count = count"]],
		breaks: [COUNT],
	},
];

const tear = (directory: string, seed: number) =>
	new Promise<{ readonly code: number; readonly output: string }>((resolve) => {
		execFile(
			path.join(ROOT, "node_modules/.bin/tear"),
			[
				"test",
				"tests/model/spectrum.system.ts",
				"--schedule",
				"random",
				"--runs",
				RUNS,
				"--seed",
				String(seed),
			],
			{ cwd: directory, maxBuffer: 2 ** 26 },
			(error, stdout, stderr) => {
				resolve({ code: error ? Number(error.code) : 0, output: stdout + stderr });
			},
		);
	});

const checkRuns = async (seed: number): Promise<void> => {
	const { code, output } = await tear(ROOT, seed);
	if (code !== 0) {
		throw new Error(`Seed ${seed} failed:\n${output}`);
	}
	console.log(`holds   seed ${seed}: ${/\d+ runs?, \d+ steps/u.exec(output)?.[0] ?? RUNS}`);
};

const checkFault = ({ name, changes, breaks }: Fault): Promise<void> =>
	inCopy(PARTS, async (copy) => {
		symlinkSync(path.join(ROOT, "node_modules"), path.join(copy, "node_modules"));
		for (const [from, to] of changes) {
			plant(copy, STORE, from, to);
		}
		const { code, output } = await tear(copy, 1);
		const found = /failed: assert:([\w-]+)/u.exec(output)?.[1] ?? "nothing";
		if (code === 0 || !breaks.includes(found)) {
			throw new Error(`Tear did not notice that ${name} (it reported ${found}):\n${output}`);
		}
		console.log(`caught  ${name}: ${found}`);
	});

const [part = "all"] = process.argv.slice(2);
/** Every seed meets other overlaps, so CI and the nightly run each start at seeds of their own. */
const first = Number(process.env["FIRST_SEED"] ?? 1);
const seeds = Array.from({ length: availableParallelism() }, (_, index) => first + index);
await runAll([
	...(part === "faults" ? [] : seeds.map((seed) => () => checkRuns(seed))),
	...(part === "runs" ? [] : FAULTS.map((fault) => () => checkFault(fault))),
]);
