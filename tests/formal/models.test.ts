/** Runs the model checkers on the protocols, and then on the same protocols with faults in them. */
import { spawnSync } from "node:child_process";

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
		expect(output.match(/^caught/gmu)?.length).toBeGreaterThanOrEqual(16);
	});
});

describe("the real store under every kind of overlap", () => {
	it("SHIP-07 LIGHT-08 keeps its promises in hundreds of simulated runs", () => {
		const { status, output } = run("scripts/model-test.ts", "runs");
		expect(status, output).toBe(0);
	});

	it("SHIP-08 LIGHT-08 planted races are found", () => {
		const { status, output } = run("scripts/model-test.ts", "faults");
		expect(status, output).toBe(0);
		expect(output.match(/^caught/gmu)?.length).toBeGreaterThanOrEqual(4);
	});
});
