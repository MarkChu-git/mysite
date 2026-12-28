/** Runs the checkers and the provers on the protocols, and then on the same with faults in them. */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

import { describe, expect, it } from "vite-plus/test";

const run = (...args: readonly string[]) => {
	const { status, stdout, stderr } = spawnSync("bun", args, { encoding: "utf8" });
	return { status, output: stdout + stderr };
};

describe("formal models", () => {
	it("SHIP-07 every reachable state keeps the promises, and no function is left out", () => {
		const { status, output } = run("scripts/formal.ts", "models");
		expect(output).not.toMatch(/calls no/u);
		expect(status, output).toBe(0);
	});

	it("SHIP-08 every planted fault breaks the promise it should", () => {
		const { status, output } = run("scripts/formal.ts", "faults");
		expect(status, output).toBe(0);
		expect(output.match(/^caught/gmu)?.length).toBeGreaterThanOrEqual(37);
	});
});

/** Dafny needs .NET. Without it these are left out, but CI sets NEED_PROVERS. */
const hasProvers =
	process.env["NEED_PROVERS"] !== undefined ||
	(existsSync("formal/proofs/.z3") && spawnSync("dotnet", ["--version"]).status === 0);

describe.skipIf(!hasProvers)("proofs", () => {
	it("SHIP-09 hold for any number of visitors, days, wavelengths and tries", () => {
		const { status, output } = run("scripts/proofs.ts", "laws");
		expect(status, output).toBe(0);
		expect(output.match(/^proved/gmu)).toHaveLength(4);
	});

	it("SHIP-10 fail as soon as one line that they need is wrong", () => {
		const { status, output } = run("scripts/proofs.ts", "faults");
		expect(status, output).toBe(0);
		expect(output.match(/^caught/gmu)?.length).toBeGreaterThanOrEqual(23);
	});
});

describe("the real store under every kind of overlap", () => {
	it("SHIP-07 LIGHT-08 keeps its promises in every simulated run", () => {
		const { status, output } = run("scripts/model-test.ts", "runs");
		expect(status, output).toBe(0);
	});

	it("SHIP-08 LIGHT-08 planted races are found", () => {
		const { status, output } = run("scripts/model-test.ts", "faults");
		expect(status, output).toBe(0);
		expect(output.match(/^caught/gmu)?.length).toBeGreaterThanOrEqual(4);
	});
});
