import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { Spectrum } from "#/server/contract.ts";

import { app, ask, empty, leave, limiter, migrate, read, rows } from "./setup.ts";

beforeAll(migrate);

beforeEach(empty);

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const spectrum = (target = app()) => read<Spectrum>(ask(target, "/api/spectrum"));

describe("leaving light", () => {
	it("LIGHT-01 counts the first wavelength of a visitor", async () => {
		const response = await leave(app(), 589);
		expect(response.status).toBe(200);
		const kept = { total: 1, counts: [{ nm: 589, count: 1 }] };
		await expect(response.json()).resolves.toStrictEqual(kept);
		await expect(spectrum()).resolves.toStrictEqual(kept);
	});

	it("LIGHT-02 moves the light when the visitor picks another on the same day", async () => {
		const target = app();
		await leave(target, 589);
		await leave(target, 450, "192.0.2.2");
		await expect((await leave(target, 450)).json()).resolves.toStrictEqual({
			total: 2,
			counts: [{ nm: 450, count: 2 }],
		});
	});

	it("LIGHT-09 is safe to repeat", async () => {
		const target = app();
		await leave(target, 589);
		await expect((await leave(target, 589)).json()).resolves.toMatchObject({ total: 1 });
	});

	it("LIGHT-02 counts the same visitor again the next day", async () => {
		const target = app();
		vi.useFakeTimers({ now: new Date("2026-12-01T23:59:00Z"), toFake: ["Date"] });
		await leave(target, 589);
		vi.setSystemTime(new Date("2026-12-02T00:01:00Z"));
		await expect((await leave(target, 589)).json()).resolves.toStrictEqual({
			total: 2,
			counts: [{ nm: 589, count: 2 }],
		});
	});

	it.each([379, 701, 500.5, "589", null, true, [], {}, undefined, -1, 1e308])(
		"LIGHT-03 refuses %j and keeps nothing",
		async (nm) => {
			const response = await leave(app(), nm);
			expect(response.status).toBe(400);
			expect(response.headers.get("content-type")).toContain("application/problem+json");
			await expect(spectrum()).resolves.toStrictEqual({ total: 0, counts: [] });
			await expect(rows("SELECT * FROM salt")).resolves.toStrictEqual([]);
		},
	);

	it.each([380, 700])("LIGHT-03 accepts the edge of the visible range, %i", async (nm) => {
		expect((await leave(app(), nm)).status).toBe(200);
	});

	it("LIGHT-04 stops a visitor who is too fast, and only that visitor", async () => {
		const target = app({ LIMITER: limiter((key) => !key.endsWith("192.0.2.9")) });
		const response = await leave(target, 589, "192.0.2.9");
		expect(response.status).toBe(429);
		await expect(response.json()).resolves.toMatchObject({
			status: 429,
			title: "Too many requests",
		});
		await expect(spectrum(target)).resolves.toStrictEqual({ total: 0, counts: [] });
		expect((await leave(target, 589)).status).toBe(200);
	});

	it("LIGHT-04 limits leaving light and page speed reports separately", async () => {
		const keys: string[] = [];
		const target = app({ LIMITER: limiter((key) => keys.push(key) > 0) });
		await leave(target, 589);
		await ask(target, "/api/visits", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				page: "/",
				vitals: [{ name: "LCP", value: 900, rating: "good" }],
			}),
		});
		expect(keys).toStrictEqual(["leave:192.0.2.1", "visits:192.0.2.1"]);
	});

	it("LIGHT-04 stays open when the limiter itself breaks", async () => {
		const target = app({
			LIMITER: { limit: () => Promise.reject(new Error("limiter down")) },
		});
		expect((await leave(target, 589)).status).toBe(200);
	});

	it("LIGHT-08 counts a visitor once, however many requests arrive together", async () => {
		const target = app();
		const picks = Array.from({ length: 12 }, (_, index) => 400 + index);
		const responses = await Promise.all(picks.map((nm) => leave(target, nm)));
		expect(responses.map(({ status }) => status)).toStrictEqual(picks.map(() => 200));
		const { total, counts } = await spectrum(target);
		expect(total).toBe(1);
		expect(counts).toHaveLength(1);
		await expect(rows("SELECT nm FROM visit")).resolves.toStrictEqual([{ nm: counts[0]?.nm }]);
	});

	it("LIGHT-08 counts every visitor when many arrive together", async () => {
		const target = app();
		await Promise.all(
			Array.from({ length: 12 }, (_, index) => leave(target, 500, `198.51.100.${index}`)),
		);
		await expect(spectrum(target)).resolves.toStrictEqual({
			total: 12,
			counts: [{ nm: 500, count: 12 }],
		});
	});
});

describe("privacy", () => {
	it("LIGHT-05 stores no address, and another name for the same visitor each day", async () => {
		const target = app();
		vi.useFakeTimers({ now: new Date("2026-12-01T12:00:00Z"), toFake: ["Date"] });
		await leave(target, 589, "203.0.113.77");
		vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
		await leave(target, 589, "203.0.113.77");
		const visits = await rows<{ visitor: string }>("SELECT * FROM visit ORDER BY day");
		expect(visits).toHaveLength(2);
		expect(visits[0]?.visitor).not.toBe(visits[1]?.visitor);
		const everything = JSON.stringify([
			visits,
			await rows("SELECT * FROM salt"),
			await rows("SELECT * FROM spectrum"),
		]);
		expect(everything).not.toContain("203.0.113.77");
		for (const { visitor } of visits) {
			expect(visitor).toMatch(/^[0-9a-f]{64}$/u);
		}
	});

	it("LIGHT-05 uses one secret per day for everyone", async () => {
		const target = app();
		await Promise.all([leave(target, 500, "192.0.2.3"), leave(target, 501, "192.0.2.4")]);
		await expect(rows("SELECT * FROM salt")).resolves.toHaveLength(1);
	});

	it("LIGHT-06 forgets visitors and secrets from before yesterday, and keeps the light", async () => {
		const target = app();
		vi.useFakeTimers({ now: new Date("2026-12-01T12:00:00Z"), toFake: ["Date"] });
		for (const day of ["01", "02", "03"]) {
			vi.setSystemTime(new Date(`2026-12-${day}T12:00:00Z`));
			// oxlint-disable-next-line no-await-in-loop -- one day after another
			await leave(target, 589);
		}
		await target.tend();
		const days = [{ day: "2026-12-02" }, { day: "2026-12-03" }];
		await expect(rows("SELECT day FROM visit ORDER BY day")).resolves.toStrictEqual(days);
		await expect(rows("SELECT day FROM salt ORDER BY day")).resolves.toStrictEqual(days);
		await expect(spectrum(target)).resolves.toMatchObject({ total: 3 });
	});

	it("LIGHT-06 has nothing to do on an empty database", async () => {
		await expect(app().tend()).resolves.toBeUndefined();
	});
});

describe("the database itself", () => {
	it.each([
		["a wavelength out of range", "INSERT INTO spectrum VALUES (900, 1)"],
		["a negative count", "INSERT INTO spectrum VALUES (500, -1)"],
		["half a wavelength", "INSERT INTO spectrum VALUES (500.5, 1)"],
		["a visit out of range", "INSERT INTO visit VALUES ('v', '2026-12-01', 100)"],
		["a day without a secret", "INSERT INTO salt VALUES ('2026-12-01', NULL)"],
	])("refuses %s", async (_case, sql) => {
		await expect(env.DB.prepare(sql).run()).rejects.toThrow(/constraint|datatype|cannot store/iu);
	});

	it("finds old visits without reading them all", async () => {
		const plan = await rows<{ detail: string }>(
			"EXPLAIN QUERY PLAN DELETE FROM visit WHERE day < '2026-12-01'",
		);
		expect(plan.map(({ detail }) => detail).join(",")).toContain("visit_day");
	});
});
