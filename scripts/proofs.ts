/**
 * Checks the proofs in `formal/proofs` with Dafny, and then breaks the code or the protocol, one
 * line at a time, and expects the proof that needs this line to fail.
 *
 * LemmaScript turns the TypeScript that the page runs into Dafny each time, so a proof can never be
 * about an older version of the code.
 *
 * Usage: bun scripts/proofs.ts [install|laws|faults]
 */
import { execFile, execFileSync } from "node:child_process";
import { chmodSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { inCopy, plant, ROOT, runAll } from "./formal/broken-copy.ts";

const HOME = path.join(ROOT, "formal/proofs");
const Z3 = path.join(HOME, ".z3");
const SUBMISSION = "src/domain/submission.ts";
const GATE = "src/domain/gate.ts";
const DOOR = "formal/proofs/gate.dfy";
const VISITS = "formal/proofs/visits.dfy";
const REVISIONS = "src/domain/revisions.ts";
const REVISIONS_LAW = "formal/proofs/revisions.dfy";

interface Law {
	readonly file: string;
	/** The code that it is about. A protocol in several places is written down in the law itself. */
	readonly source?: string;
	readonly theorems: readonly string[];
}

const LAWS = {
	submission: {
		file: "formal/proofs/submission.dfy",
		source: SUBMISSION,
		theorems: ["EveryHistoryHolds", "OneGoodTryIsEnough"],
	},
	gate: {
		file: DOOR,
		source: GATE,
		theorems: [
			"EveryHistoryHolds",
			"OldCookiesStayDead",
			"OwnerGetsIn",
			"SignInIsOpen",
			"NothingIsAskedInVain",
		],
	},
	visits: {
		file: VISITS,
		theorems: ["EveryHistoryHolds", "ForgettingTakesNoLight", "OldIsForgotten"],
	},
	revisions: {
		file: REVISIONS_LAW,
		source: REVISIONS,
		theorems: ["EveryHistoryHolds", "HistoryStays", "OnlyOneIsNext", "NobodyGoesBack"],
	},
} as const satisfies Record<string, Law>;

interface Fault {
	readonly law: keyof typeof LAWS;
	readonly file: string;
	readonly from: string;
	readonly to: string;
	/** The lemma that must fail. */
	readonly breaks: string;
}

const FAULTS: readonly Fault[] = [
	{
		law: "submission",
		file: SUBMISSION,
		from: 'isUnsure: state.isUnsure || event.problem === "failed"',
		to: "isUnsure: state.isUnsure",
		breaks: "StepKeepsInv",
	},
	{
		law: "submission",
		file: SUBMISSION,
		from: "kept: state.sending, isUnsure",
		to: "kept: state.pick, isUnsure",
		breaks: "StepKeepsInv",
	},
	{
		law: "submission",
		file: SUBMISSION,
		from: "state.sending === undefined && state.pick !== surelyKept(state)",
		to: "state.pick !== surelyKept(state)",
		breaks: "StepKeepsInv",
	},
	{
		law: "submission",
		file: SUBMISSION,
		from: "kept: state.sending, isUnsure: false",
		to: "kept: state.sending, isUnsure: state.isUnsure",
		breaks: "OneGoodTryIsEnough",
	},
	{
		law: "gate",
		file: GATE,
		from: "if (!knock.isHome) {",
		to: "if (false) {",
		breaks: "OnlyTheOwnerOpens",
	},
	{
		law: "gate",
		file: GATE,
		from: " || !knock.who.accounts.some((github) => isOwner(github))",
		to: "",
		breaks: "OnlyTheOwnerOpens",
	},
	{
		law: "gate",
		file: GATE,
		from: "!knock.who.hasSession || ",
		to: "",
		breaks: "OnlyTheOwnerOpens",
	},
	{
		law: "gate",
		file: GATE,
		from: "!knock.who.hasSession || ",
		to: "",
		breaks: "OldCookiesStayDead",
	},
	{
		law: "gate",
		file: GATE,
		from: "knock.origin !== knock.site",
		to: "knock.origin !== undefined && knock.origin !== knock.site",
		breaks: "NobodyWritesFromAfar",
	},
	{
		law: "gate",
		file: GATE,
		from: 'knock.isJson ? { type: "write" } : { type: "refuse", status: 415 }',
		to: '{ type: "write" }',
		breaks: "NobodyWritesFromAfar",
	},
	{
		law: "gate",
		file: GATE,
		from: 'knock.fetchSite !== "same-origin"',
		to: 'knock.fetchSite === "cross-site"',
		breaks: "NobodyWritesFromAfar",
	},
	{
		law: "gate",
		file: GATE,
		from: 'pathname === "/api/auth/sign-out"',
		to: 'pathname.startsWith("/api/auth/sign-out")',
		breaks: "FewReachBetterAuth",
	},
	{
		law: "gate",
		file: GATE,
		from: "if (!knock.isWithinLimit) {",
		to: "if (false) {",
		breaks: "FewReachBetterAuth",
	},
	{
		law: "gate",
		file: GATE,
		from: "if (knock.isSmall === undefined) {",
		to: "if (knock.isSmall !== true) {",
		breaks: "NothingIsAskedInVain",
	},
	{
		law: "gate",
		file: GATE,
		from: "if (!knock.isWithinLimit) {",
		to: "if (knock.isWithinLimit) {",
		breaks: "SignInIsOpen",
	},
	{
		law: "gate",
		file: GATE,
		from: "github === OWNER",
		to: 'github === OWNER || github !== ""',
		breaks: "SignInLeavesNoTrace",
	},
	{
		law: "gate",
		file: GATE,
		from: "knock.fetchSite !== undefined && knock.fetchSite",
		to: "knock.fetchSite",
		breaks: "OwnerGetsIn",
	},
	{
		law: "gate",
		file: DOOR,
		from: "w.now < w.sessions[cookie.token].expiresAt\n}",
		to: "true\n}",
		breaks: "OldCookiesStayDead",
	},
	{
		law: "gate",
		file: DOOR,
		from: "w.now < w.sessions[token].expiresAt <= until",
		to: "w.sessions[token].expiresAt <= until",
		breaks: "StepKeepsInv",
	},
	{
		law: "visits",
		file: VISITS,
		from: "w.visits[name].day + 1 >= w.today :: w.visits[name]",
		to: "w.visits[name].day >= w.today :: w.visits[name]",
		breaks: "StepKeepsInv",
	},
	{
		law: "visits",
		file: VISITS,
		from: "if r.day in w.salts then",
		to: "if false then",
		breaks: "StepKeepsInv",
	},
	{
		law: "visits",
		file: VISITS,
		from: "Count(w, w.visits[name].nm) - 1]",
		to: "Count(w, w.visits[name].nm)]",
		breaks: "MoveKeepsCounts",
	},
	{
		law: "visits",
		file: VISITS,
		from: "day in w.salts && day + 1 >= w.today :: w.salts[day]",
		to: "day in w.salts :: w.salts[day]",
		breaks: "OldIsForgotten",
	},
	{
		law: "revisions",
		file: REVISIONS,
		from: "from === latest",
		to: "from <= latest",
		breaks: "TakeKeepsInv",
	},
	{
		law: "revisions",
		file: REVISIONS,
		from: "newer: event.revision, isSending: false",
		to: "from: event.revision, isSending: false",
		breaks: "EditorsKeepInv",
	},
	{
		law: "revisions",
		file: REVISIONS,
		from: "asked + 60_000",
		to: "asked + 90_000",
		breaks: "ShowingKeepsInv",
	},
	{
		law: "revisions",
		file: REVISIONS,
		from: "found < shown.revision ? shown",
		to: "found < 0 ? shown",
		breaks: "NobodyGoesBack",
	},
	{
		law: "revisions",
		file: REVISIONS_LAW,
		from: "q.found.value.revision, q.asked)",
		to: "q.found.value.revision, w.now)",
		breaks: "ShowingKeepsInv",
	},
	{
		law: "revisions",
		file: REVISIONS_LAW,
		from: "log := w.log + [Saved(",
		to: "log := [Saved(",
		breaks: "HistoryStays",
	},
];

const setUp = (command: string, ...args: readonly string[]) =>
	execFileSync(command, args, { cwd: HOME, stdio: "inherit" });

const install = () => {
	setUp("bun", "install", "--frozen-lockfile");
	setUp("dotnet", "tool", "restore");
	if (!existsSync(Z3)) {
		const pinned = ["--require-hashes", "--no-deps", "--requirement", "requirements.txt"];
		setUp("python3", "-m", "pip", "install", "--quiet", "--target", Z3, ...pinned);
		chmodSync(path.join(Z3, "bin/z3"), 0o755);
	}
};

const run = (command: string, args: readonly string[], cwd: string) =>
	new Promise<{ readonly code: number; readonly output: string }>((resolve) => {
		const env = { ...process.env, PATH: `${path.join(Z3, "bin")}:${process.env["PATH"]}` };
		execFile(command, args, { cwd, env, maxBuffer: 2 ** 26 }, (error, stdout, stderr) => {
			resolve({ code: error ? 1 : 0, output: stdout + stderr });
		});
	});

const prove = async (copy: string, { file, source }: Law) => {
	if (source !== undefined) {
		const lsc = path.join(HOME, "node_modules/.bin/lsc");
		const { code, output } = await run(lsc, ["gen", "--backend=dafny", source], copy);
		// What it does not understand must not be left out quietly.
		if (code !== 0 || /warning|error/iu.test(output)) {
			throw new Error(`${source} cannot be turned into Dafny:\n${output}`);
		}
	}
	const limit = ["--verification-time-limit", "60"];
	return run("dotnet", ["dafny", "verify", path.join(copy, file), ...limit], HOME);
};

const PARTS = ["formal/proofs", "src/domain", "tsconfig.json", "package.json"];

/** SHIP-09 */
const checkLaw = (law: Law): Promise<void> =>
	inCopy(PARTS, async (copy) => {
		const text = readFileSync(path.join(copy, law.file), "utf8");
		const missing = law.theorems.filter((name) => !text.includes(`lemma ${name}(`));
		// Whoever writes one of these takes something for granted without a proof.
		const granted = /\bassume\b|\{:axiom\}|\{:verify false\}|\{:extern/u.exec(text)?.[0];
		const { code, output } = await prove(copy, law);
		const count = /finished with (\d+) verified, 0 errors/u.exec(output)?.[1];
		if (code !== 0 || count === undefined || missing.length > 0 || granted !== undefined) {
			throw new Error(
				`${law.file} is not proved. Missing: ${missing.join(", ")}. Granted: ${granted}.\n${output}`,
			);
		}
		console.log(`proved  ${law.file}: ${law.theorems.join(", ")} (${count} parts)`);
	});

/** The lemmas in which Dafny found something that it cannot prove. */
const failedIn = (text: string, file: string, output: string): readonly string[] => {
	const lines = text.split("\n");
	const errors = output.matchAll(/(?<name>[\w.]+)\((?<line>\d+),\d+\): Error/gu);
	return [...errors]
		.filter(({ groups }) => groups?.["name"] === path.basename(file))
		.map(({ groups }) => {
			const above = lines.slice(0, Number(groups?.["line"])).toReversed();
			return above.map((words) => /^lemma (\w+)/u.exec(words)?.[1]).find(Boolean) ?? "nothing";
		});
};

/** SHIP-10 */
const checkFault = ({ law, file, from, to, breaks }: Fault): Promise<void> =>
	inCopy(PARTS, async (copy) => {
		plant(copy, file, from, to);
		const { code, output } = await prove(copy, LAWS[law]);
		const text = readFileSync(path.join(copy, LAWS[law].file), "utf8");
		const found = failedIn(text, LAWS[law].file, output);
		// A fault that Dafny cannot even read says nothing about the proof.
		const isRead = /finished with \d+ verified/u.test(output);
		if (code === 0 || !isRead || !found.includes(breaks)) {
			throw new Error(
				`${breaks} still holds when "${from}" becomes "${to}" (failed: ${found.join(", ")}):\n${output}`,
			);
		}
		console.log(`caught  ${law}: ${breaks}, broken in ${file}`);
	});

const [part = "all"] = process.argv.slice(2);
if (part === "install") {
	install();
} else {
	await runAll([
		...(part === "faults" ? [] : Object.values(LAWS).map((law) => () => checkLaw(law))),
		...(part === "laws" ? [] : FAULTS.map((fault) => () => checkFault(fault))),
	]);
}
