import { createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, beforeEach, describe, expect, it } from "vite-plus/test";

import worker from "#/server.ts";

import { empty, migrate, rows } from "./setup.ts";

beforeAll(migrate);

beforeEach(empty);

const get = (path: string, init?: RequestInit<IncomingRequestCfProperties>) =>
	worker.fetch(
		new Request(`https://site.test${path}`, init) as Parameters<typeof worker.fetch>[0],
		env,
	);

describe("every response", () => {
	it.each(["/", "/zh", "/missing", "/api/health", "/api/missing", "/apix"])(
		"SHELL-09 %s carries the security headers",
		async (path) => {
			const { headers } = await get(path);
			expect(headers.get("strict-transport-security")).toContain("max-age=63072000");
			expect(headers.get("x-content-type-options")).toBe("nosniff");
			expect(headers.get("x-frame-options")).toBe("DENY");
			expect(headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
			expect(headers.get("permissions-policy")).toContain("camera=()");
			expect(headers.get("cross-origin-opener-policy")).toBe("same-origin");
			expect(headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
		},
	);

	it("SHELL-09 allows only scripts with this response's own nonce", async () => {
		const policies = await Promise.all(
			["/", "/"].map(async (path) => {
				const response = await get(path);
				const nonce = /'nonce-([^']+)'/u.exec(
					response.headers.get("content-security-policy") ?? "",
				)?.[1];
				await expect(response.text()).resolves.toContain(`nonce="${nonce}"`);
				return nonce;
			}),
		);
		expect(policies[0]).toMatch(/^[0-9a-f]{32}$/u);
		expect(policies[0]).not.toBe(policies[1]);
	});
});

describe("routing", () => {
	it("sends /api to the API and everything else to the pages", async () => {
		expect((await get("/api")).headers.get("content-type")).not.toContain("text/html");
		expect((await get("/api/health")).headers.get("content-type")).toContain("json");
		expect((await get("/apix")).headers.get("content-type")).toContain("text/html");
	});

	it("GRAIN-08 gives every page the days that are known", async () => {
		await env.DB.prepare("INSERT INTO history VALUES (1, ?)")
			.bind('{"from":"2024-02-01","total":7,"days":[3,4]}')
			.run();
		await expect((await get("/")).text()).resolves.toMatch(/(?:7|1271) things$/u);
	});

	it("SHELL-16 gives every page the light for its picture", async () => {
		await expect((await get("/")).text()).resolves.toMatch(/<\/script>[a-z]+ \d+ things$/u);
	});

	it("LIGHT-04 stops the sixty-first request in a minute", { timeout: 15_000 }, async () => {
		// The local limiter counts by the minute of the clock, so all of them have to fit in one.
		const left = 60_000 - (Date.now() % 60_000);
		if (left < 8000) {
			await scheduler.wait(left + 50);
		}
		const statuses: number[] = [];
		for (let turn = 0; turn < 61; turn += 1) {
			const response = await get("/api/spectrum/mine", {
				method: "PUT",
				headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.50" },
				body: '{"nm":500}',
			});
			statuses.push(response.status);
		}
		expect(statuses).toStrictEqual([...Array.from({ length: 60 }, () => 200), 429]);
	});

	it("LIGHT-06 cleans up on schedule", async () => {
		await env.DB.prepare("INSERT INTO salt VALUES ('2020-01-01', 'old')").run();
		await worker.scheduled(createScheduledController(), env);
		await expect(rows("SELECT * FROM salt")).resolves.toStrictEqual([]);
	});
});
