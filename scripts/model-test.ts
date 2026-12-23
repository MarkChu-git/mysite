/**
 * Drives the real API with Tear, then breaks the code in a copy and expects Tear to notice.
 *
 * Usage: bun scripts/model-test.ts [runs|faults]. `TEAR_RUNS` sets the runs per process.
 */
import { execFile } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.join(import.meta.dirname, "..");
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

const checkRuns = async (seed: number): Promise<string | undefined> => {
	const { code, output } = await tear(ROOT, seed);
	if (code !== 0) {
		return `Seed ${seed} failed:\n${output}`;
	}
	console.log(`holds   seed ${seed}: ${/\d+ runs?, \d+ steps/u.exec(output)?.[0] ?? RUNS}`);
	return undefined;
};

const checkFault = async ({ name, changes, breaks }: Fault): Promise<string | undefined> => {
	const directory = mkdtempSync(path.join(tmpdir(), "tear-"));
	try {
		for (const part of [
			"src",
			"data",
			"tests/model",
			"migrations",
			"tsconfig.json",
			"package.json",
		]) {
			cpSync(path.join(ROOT, part), path.join(directory, part), { recursive: true });
		}
		symlinkSync(path.join(ROOT, "node_modules"), path.join(directory, "node_modules"));
		let text = readFileSync(path.join(directory, STORE), "utf8");
		for (const [from, to] of changes) {
			if (!text.includes(from)) {
				return `${STORE} no longer contains the line to break: ${from}`;
			}
			text = text.replace(from, () => to);
		}
		writeFileSync(path.join(directory, STORE), text);
		const { code, output } = await tear(directory, 1);
		const found = /failed: assert:([\w-]+)/u.exec(output)?.[1] ?? "nothing";
		if (code === 0 || !breaks.includes(found)) {
			return `Tear did not notice that ${name} (it reported ${found}):\n${output}`;
		}
		console.log(`caught  ${name}: ${found}`);
		return undefined;
	} finally {
		rmSync(directory, { recursive: true });
	}
};

const [part = "all"] = process.argv.slice(2);
/** The nightly run starts at other seeds, and so meets other overlaps. */
const first = Number(process.env["FIRST_SEED"] ?? 1);
const seeds = Array.from({ length: availableParallelism() }, (_, index) => first + index);
const problems = await Promise.all([
	...(part === "faults" ? [] : seeds.map(checkRuns)),
	...(part === "runs" ? [] : FAULTS.map(checkFault)),
]);
const failed = problems.filter((problem) => problem !== undefined);
if (failed.length > 0) {
	console.error(failed.join("\n\n"));
	process.exit(1);
}
