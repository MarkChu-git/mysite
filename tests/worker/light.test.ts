import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { app, empty, leave, migrate } from "./setup.ts";

beforeAll(migrate);

beforeEach(empty);

afterEach(() => {
	vi.restoreAllMocks();
});

describe("SHELL-16 the light that a link is shown in", () => {
	it("is that of one of the visitors, and not always the same", async () => {
		await leave(app(), 450, "192.0.2.1");
		await leave(app(), 530, "192.0.2.2");
		const target = app();
		const seen = new Set<string>();
		for (let turn = 0; turn < 64; turn += 1) {
			seen.add(await target.light());
		}
		expect([...seen].toSorted()).toStrictEqual(["blue", "green"]);
	});

	it("is a warm one before the first visitor, and asks the database once a minute", async () => {
		const target = app();
		await expect(target.light()).resolves.toBe("orange");
		await env.DB.prepare("INSERT INTO spectrum VALUES (450, 1)").run();
		await expect(target.light()).resolves.toBe("orange");
		await expect(app().light()).resolves.toBe("blue");
	});

	it("does not wait for what another visitor has asked", async () => {
		await leave(app(), 450, "192.0.2.1");
		let asked = 0;
		const DB = {
			prepare: (sql: string) => ({
				bind: () => ({
					all: () => {
						asked += 1;
						// The first visitor has gone, and with them the answer to their question.
						return asked === 1 ? Promise.race([]) : env.DB.prepare(sql).all();
					},
				}),
			}),
		} as unknown as D1Database;
		const said = vi.spyOn(console, "log").mockImplementation(() => {});
		const target = app({ DB });
		const first = target.light();
		await expect(target.light()).resolves.toBe("blue");
		expect(said).not.toHaveBeenCalled();
		await first;
	});

	it("is there without a database", async () => {
		const said = vi.spyOn(console, "log").mockImplementation(() => {});
		const DB = {
			prepare: () => {
				throw new Error("away");
			},
		} as unknown as D1Database;
		await expect(app({ DB }).light()).resolves.toBe("orange");
		expect(said.mock.calls.flat().join(" ")).toContain("The light could not be read");
	});
});
