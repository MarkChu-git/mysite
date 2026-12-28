import { execFile } from "node:child_process";
/**
 * Checks every model in `formal/`, then breaks the code or the model in a copy, one line at a time,
 * and expects the checker to name the rule that the break violates.
 *
 * Usage: bun scripts/formal.ts [models|faults]
 */
import path from "node:path";
import { promisify } from "node:util";

import { inCopy, plant, ROOT, runAll } from "./formal/broken-copy.ts";

const TLA = path.join(ROOT, "node_modules/.bin/tla");
const MODELS = [
	"box.tla.ts",
	"canvas.tla.ts",
	"submission.tla.ts",
	"mood.tla.ts",
	"gate.tla.ts",
	"revisions.tla.ts",
	"published.tla.ts",
	"Visits.tla",
] as const;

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
const MOOD = "src/domain/mood.ts";
const BOX = "src/domain/box.ts";
const GATE = "src/domain/gate.ts";
const GATE_WORLD = "formal/gate.tla.ts";
const REVISIONS = "src/domain/revisions.ts";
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
		model: "mood.tla.ts",
		file: MOOD,
		from: "if (facts.isHeld) {",
		to: 'if (facts.isHeld && mood !== "leap") {',
		breaks: "hangsFromTheHand",
	},
	{
		model: "mood.tla.ts",
		file: MOOD,
		from: 'case "held": {\n\t\t\treturn "fall";',
		to: 'case "held": {\n\t\t\treturn "rest";',
		breaks: "neverWalksOnAir",
	},
	{
		model: "mood.tla.ts",
		file: MOOD,
		from: 'return facts.isUp ? mood : "rest";',
		to: 'return "rest";',
		breaks: "neverWalksOnAir",
	},
	{
		model: "mood.tla.ts",
		file: MOOD,
		from: 'mood === "rest" ? "notice" : mood',
		to: 'mood === "rest" ? "rest" : mood',
		breaks: "isLeft",
	},
	{
		model: "box.tla.ts",
		file: BOX,
		from: "claim.isTaken && claim.cat === coat",
		to: "claim.cat === coat",
		breaks: "nobodyJumps",
	},
	{
		model: "box.tla.ts",
		file: BOX,
		from: "{ cat: closest, isTaken: false }",
		to: "{ cat: closest, isTaken: true }",
		breaks: "inTheBoxIsAtTheBox",
	},
	{
		model: "box.tla.ts",
		file: BOX,
		from: "{ cat: undefined, isTaken: false } : claim",
		to: "{ cat: claim.cat, isTaken: false } : claim",
		breaks: "heldHasNoBox",
	},
	{
		model: "box.tla.ts",
		file: BOX,
		from: "{ cat: coat, isTaken: true }",
		to: "{ cat: coat, isTaken: false }",
		breaks: "isLeftWithBox",
	},
	{
		model: "gate.tla.ts",
		file: GATE,
		from: "if (!knock.isHome) {",
		to: "if (false) {",
		breaks: "nothingElsewhere",
	},
	{
		model: "gate.tla.ts",
		file: GATE,
		from: "if (!knock.isSetUp) {",
		to: "if (false) {",
		breaks: "shutUntilSetUp",
	},
	{
		model: "gate.tla.ts",
		file: GATE,
		from: "github === OWNER",
		to: 'github !== ""',
		breaks: "strangersLeaveNoTrace",
	},
	{
		model: "gate.tla.ts",
		file: GATE,
		from: " || !knock.who.accounts.some((github) => isOwner(github))",
		to: "",
		breaks: "nothingLeaks",
	},
	{
		model: "gate.tla.ts",
		file: GATE,
		from: "!knock.who.hasSession || ",
		to: "",
		breaks: "nothingLeaks",
	},
	{
		model: "gate.tla.ts",
		file: GATE,
		from: "knock.origin !== knock.site",
		to: "knock.origin !== undefined && knock.origin !== knock.site",
		breaks: "nobodyElseWrites",
	},
	{
		model: "gate.tla.ts",
		file: GATE,
		from: 'knock.fetchSite !== undefined && knock.fetchSite !== "same-origin"',
		to: 'knock.fetchSite === "same-site"',
		breaks: "nobodyElseReads",
	},
	{
		model: "gate.tla.ts",
		file: GATE,
		from: 'knock.place !== "content" || (',
		to: "(",
		breaks: "readingIsNotWriting",
	},
	{
		model: "gate.tla.ts",
		file: GATE,
		from: '(place === "start" || place === "leave") && method === "POST"',
		to: 'place !== "figures" && place !== "content"',
		breaks: "onlyThreeWays",
	},
	{
		model: "gate.tla.ts",
		file: GATE,
		from: "if (!knock.isWithinLimit) {",
		to: "if (false) {",
		breaks: "neverFlooded",
	},
	{
		model: "gate.tla.ts",
		file: GATE,
		from: 'return knock.isSmall ? { type: "handOver" } : { type: "refuse", status: 413 };',
		to: 'return { type: "handOver" };',
		breaks: "neverFlooded",
	},
	{
		model: "gate.tla.ts",
		file: GATE,
		from: 'knock.method !== "PUT" && ',
		to: "",
		breaks: "ownerCanWrite",
	},
	{
		model: "gate.tla.ts",
		file: GATE,
		from: 'if (knock.method === "GET") {',
		to: 'if (knock.method === "GET" && knock.origin === knock.site) {',
		breaks: "isReady",
	},
	{
		model: "gate.tla.ts",
		file: GATE_WORLD,
		from: '=> get(token).row === "live";',
		to: '=> get(token).row !== "none";',
		breaks: "oldCookiesAreDead",
	},
	{
		model: "gate.tla.ts",
		file: GATE_WORLD,
		from: 'set(token, { row: "none", isOver: true });',
		to: 'set(token, { row: "live", isOver: true });',
		breaks: "oldCookiesAreDead",
	},
	{
		model: "gate.tla.ts",
		file: GATE_WORLD,
		from: "const isGenuine = false;",
		to: "const isGenuine = true;",
		breaks: "nothingLeaks",
	},
	{
		model: "gate.tla.ts",
		file: GATE_WORLD,
		from: "/** @fair */",
		to: "",
		breaks: "isReady",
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
	{
		model: "revisions.tla.ts",
		file: REVISIONS,
		from: "from === latest",
		to: "from <= latest",
		breaks: "nothingIsLost",
	},
	{
		model: "revisions.tla.ts",
		file: REVISIONS,
		from: "newer: event.revision, isSending: false",
		to: "from: event.revision, isSending: false",
		breaks: "knowsWhatItSaw",
	},
	{
		model: "revisions.tla.ts",
		file: REVISIONS,
		from: "!draft.isSending && draft.newer === undefined",
		to: "draft.newer === undefined",
		breaks: "oneAtATime",
	},
	{
		model: "revisions.tla.ts",
		file: "formal/revisions.tla.ts",
		from: "/** @strongFair */",
		to: "",
		breaks: "isReady",
	},
	{
		model: "published.tla.ts",
		file: REVISIONS,
		from: "found < shown.revision ? shown",
		to: "found < 0 ? shown",
		breaks: "neverGoesBack",
	},
	{
		model: "published.tla.ts",
		file: REVISIONS,
		from: "asked + 60_000",
		to: "asked + 90_000",
		breaks: "isRecent",
	},
	{
		model: "published.tla.ts",
		file: "formal/published.tla.ts",
		from: "nextShown(shown, found.revision, asked)",
		to: "nextShown(shown, found.revision, now)",
		breaks: "isRecent",
	},
	{
		model: "published.tla.ts",
		file: "formal/published.tla.ts",
		from: "next.revision === found.revision ? found.words : words",
		to: "found.words",
		breaks: "isWhole",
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
const checkModel = async (model: string): Promise<void> => {
	const { code, output } = await check(ROOT, model);
	const skipped = output.split("\n").filter((line) => line.includes("tla-ts calls no"));
	const states = /([\d,]+) distinct states found, 0 states left/u.exec(output)?.[1];
	if (code !== 0 || states === undefined || skipped.length > 0) {
		throw new Error(`${model} does not hold:\n${skipped.join("\n")}\n${output.slice(-6000)}`);
	}
	console.log(`holds   ${model}: every one of ${states} states`);
};

/** SHIP-08 */
const checkFault = ({ model, file, from, to, breaks }: Fault): Promise<void> =>
	inCopy(["formal", "src/domain", "src/scene", "tsconfig.json", "package.json"], async (copy) => {
		plant(copy, file, from, to);
		const { code, output } = await check(copy, model);
		const names = [
			...output.matchAll(/(?:nvariant|property|properties) (\w+) (?:is|was|were) violated/gu),
		];
		if (code === 0 || !names.some(([, name]) => name === breaks)) {
			throw new Error(
				`${model} did not report ${breaks} when "${from}" became "${to}" (exit ${code}):\n${output.slice(-3000)}`,
			);
		}
		console.log(`caught  ${model}: ${breaks}, broken in ${file}`);
	});

const [part = "all"] = process.argv.slice(2);
await runAll([
	...(part === "faults" ? [] : MODELS.map((model) => () => checkModel(model))),
	...(part === "models" ? [] : FAULTS.map((fault) => () => checkFault(fault))),
]);
