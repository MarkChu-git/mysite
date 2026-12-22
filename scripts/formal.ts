import { execFile } from "node:child_process";
/**
 * Checks every model in `formal/`, then breaks the code or the model in a copy, one line at a time,
 * and expects the checker to name the rule that the break violates.
 *
 * Usage: bun scripts/formal.ts [models|faults]
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const ROOT = path.join(import.meta.dirname, "..");
const TLA = path.join(ROOT, "node_modules/.bin/tla");
const MODELS = ["canvas.tla.ts", "submission.tla.ts", "pipeline.tla.ts", "Visits.tla"] as const;

interface Fault {
	readonly model: (typeof MODELS)[number];
	readonly file: string;
	readonly from: string;
	readonly to: string;
	/** The rule that must be reported. */
	readonly breaks: string;
}

const LIFECYCLE = "src/scene/lifecycle.ts";
const SUBMISSION = "src/domain/submission.ts";
const PIPELINE = "src/domain/pipeline.ts";
const VISITS = "formal/Visits.tla";

const FAULTS: readonly Fault[] = [
	{
		model: "canvas.tla.ts",
		file: LIFECYCLE,
		from: "&& pageShown && !calm",
		to: "&& pageShown",
		breaks: "movesOnlyWhenSeen",
	},
	{
		model: "canvas.tla.ts",
		file: LIFECYCLE,
		from: 'phase === "starting" || phase === "live"',
		to: 'phase !== "failed"',
		breaks: "nothingLeaks",
	},
	{
		model: "canvas.tla.ts",
		file: LIFECYCLE,
		from: 'lost: { starting: "failed", live: "failed" }',
		to: 'lost: { starting: "failed", live: "failed", gone: "failed" }',
		breaks: "goneIsForever",
	},
	{
		model: "canvas.tla.ts",
		file: "formal/canvas.tla.ts",
		from: "/** @fair */",
		to: "",
		breaks: "isStarting",
	},
	{
		model: "submission.tla.ts",
		file: SUBMISSION,
		from: 'isUnsure: state.isUnsure || event.problem === "failed"',
		to: "isUnsure: false",
		breaks: "agreesAtRest",
	},
	{
		model: "submission.tla.ts",
		file: SUBMISSION,
		from: "kept: state.sending, isUnsure",
		to: "kept: state.pick, isUnsure",
		breaks: "neverLies",
	},
	{
		model: "submission.tla.ts",
		file: SUBMISSION,
		from: "state.sending === undefined && state.pick",
		to: "state.pick",
		breaks: "oneAtATime",
	},
	{
		model: "submission.tla.ts",
		file: "formal/submission.tla.ts",
		from: "if (stored === undefined) {\n\t\ttotal",
		to: "if (stored !== nm) {\n\t\ttotal",
		breaks: "countsOnce",
	},
	{
		model: "pipeline.tla.ts",
		file: PIPELINE,
		from: "export const HEAD_MAX = 8",
		to: "export const HEAD_MAX = 7",
		breaks: "survivesTheAddress",
	},
	{
		model: "pipeline.tla.ts",
		file: PIPELINE,
		from: "items.slice(0, count)",
		to: "items.slice(0, count + 1)",
		breaks: "neverGrows",
	},
	{
		model: "pipeline.tla.ts",
		file: PIPELINE,
		from: "items.filter((item) => item.topics.includes(topic))",
		to: "items",
		breaks: "onlyTheTopic",
	},
	{
		model: "pipeline.tla.ts",
		file: PIPELINE,
		from: ".toSpliced(from, 1).toSpliced(to, 0, command);\n\treturn isOrder(order) ?",
		to: ".toSpliced(to, 1, command);\n\treturn order.length > 0 ?",
		breaks: "usesEveryCommandOnce",
	},
	{
		model: "Visits.tla",
		file: VISITS,
		from: String.raw`x \in visits : x.day + 1 >= today`,
		to: String.raw`x \in visits : x.day >= today`,
		breaks: "CountsAreTrue",
	},
	{
		model: "Visits.tla",
		file: VISITS,
		from: String.raw`IF \E s \in salts : s.day = r.day`,
		to: "IF FALSE",
		breaks: "OneSaltPerDay",
	},
	{
		model: "Visits.tla",
		file: VISITS,
		from: String.raw`counts[nm] - Cardinality({x \in same : x.nm = nm})`,
		to: "counts[nm]",
		breaks: "CountsAreTrue",
	},
	{
		model: "Visits.tla",
		file: VISITS,
		from: "  /\\ WF_vars(Forget)\n",
		to: "",
		breaks: "OldIsForgotten",
	},
];

// oxlint-disable-next-line typescript/strict-void-return -- what `execFile` returns is not needed
const run = promisify(execFile);

const check = async (directory: string, model: string) => {
	try {
		const { stdout, stderr } = await run(TLA, ["-noTE", `formal/${model}`], {
			cwd: directory,
			maxBuffer: 2 ** 27,
			timeout: 240_000,
		});
		return { code: 0, output: stdout + stderr };
	} catch (error) {
		const { code, stdout, stderr } = error as { code: number; stdout: string; stderr: string };
		return { code, output: stdout + stderr };
	}
};

/** SHIP-07 */
const checkModel = async (model: string): Promise<string | undefined> => {
	const { code, output } = await check(ROOT, model);
	const skipped = output.split("\n").filter((line) => line.includes("tla-ts calls no"));
	const states = /([\d,]+) distinct states found, 0 states left/u.exec(output)?.[1];
	if (code !== 0 || states === undefined || skipped.length > 0) {
		return `${model} does not hold:\n${skipped.join("\n")}\n${output.slice(-6000)}`;
	}
	console.log(`holds   ${model}: every one of ${states} states`);
	return undefined;
};

/** SHIP-08 */
const checkFault = async ({
	model,
	file,
	from,
	to,
	breaks,
}: Fault): Promise<string | undefined> => {
	const directory = mkdtempSync(path.join(tmpdir(), "formal-"));
	try {
		for (const part of ["formal", "src/domain", "src/scene", "tsconfig.json", "package.json"]) {
			cpSync(path.join(ROOT, part), path.join(directory, part), { recursive: true });
		}
		const target = path.join(directory, file);
		const text = readFileSync(target, "utf8");
		if (!text.includes(from)) {
			return `${file} no longer contains the line to break: ${from}`;
		}
		writeFileSync(
			target,
			text.replace(from, () => to),
		);
		const { code, output } = await check(directory, model);
		const names = [
			...output.matchAll(/(?:nvariant|property|properties) (\w+) (?:is|was|were) violated/gu),
		];
		if (code === 0 || !names.some(([, name]) => name === breaks)) {
			return `${model} did not report ${breaks} when "${from}" became "${to}" (exit ${code}):\n${output.slice(-3000)}`;
		}
		console.log(`caught  ${model}: ${breaks}, broken in ${file}`);
		return undefined;
	} finally {
		rmSync(directory, { recursive: true });
	}
};

const [part = "all"] = process.argv.slice(2);
const jobs = [
	...(part === "faults" ? [] : MODELS.map((model) => () => checkModel(model))),
	...(part === "models" ? [] : FAULTS.map((fault) => () => checkFault(fault))),
];
const problems: string[] = [];
const work = async (): Promise<void> => {
	for (let job = jobs.shift(); job; job = jobs.shift()) {
		const problem = await job();
		if (problem !== undefined) {
			problems.push(problem);
		}
	}
};
await Promise.all(Array.from({ length: availableParallelism() }, work));
if (problems.length > 0) {
	console.error(problems.join("\n\n"));
	process.exit(1);
}
