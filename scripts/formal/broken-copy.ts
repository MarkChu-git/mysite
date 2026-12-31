import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import path from "node:path";

export const ROOT = path.join(import.meta.dirname, "../..");

const isOurs = (from: string) => !["node_modules", ".z3"].includes(path.basename(from));

/** Works in a copy of some parts of this repository, and removes it afterwards. */
export const inCopy = async <T>(
	parts: readonly string[],
	fill: (directory: string) => Promise<T>,
): Promise<T> => {
	const directory = mkdtempSync(path.join(tmpdir(), "formal-"));
	try {
		for (const part of parts) {
			cpSync(path.join(ROOT, part), path.join(directory, part), {
				recursive: true,
				filter: isOurs,
			});
		}
		return await fill(directory);
	} finally {
		rmSync(directory, { recursive: true });
	}
};

/** Puts a fault into one file of a copy. A fault that no longer fits the code has to be noticed. */
export const plant = (directory: string, file: string, from: string, to: string): void => {
	const target = path.join(directory, file);
	const text = readFileSync(target, "utf8");
	if (!text.includes(from)) {
		throw new Error(`${file} no longer contains the line to break: ${from}`);
	}
	writeFileSync(
		target,
		text.replace(from, () => to),
	);
};

/** Runs the checks side by side and fails with every problem that they report. */
export const runAll = async (
	all: readonly (() => Promise<void>)[],
	atOnce = availableParallelism(),
): Promise<void> => {
	const jobs = [...all];
	const problems: string[] = [];
	const work = async (): Promise<void> => {
		for (let job = jobs.shift(); job; job = jobs.shift()) {
			try {
				await job();
			} catch (error) {
				problems.push(String(error));
			}
		}
	};
	await Promise.all(Array.from({ length: atOnce }, work));
	if (problems.length > 0) {
		console.error(problems.join("\n\n"));
		process.exit(1);
	}
};
