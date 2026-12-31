/* oxlint-disable no-template-curly-in-string -- some faults are code with a `${…}` in it */
/**
 * Puts a fault into a copy of this repository, one for each gate, and expects the gate to find it.
 * A gate that has never failed proves nothing.
 */
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import {
	appendFileSync,
	cpSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, describe, expect, it } from "vite-plus/test";

const ROOT = process.cwd();
const copies: string[] = [];

afterAll(() => {
	for (const copy of copies.splice(0)) {
		rmSync(copy, { recursive: true });
	}
});

/** A copy with everything but the dependencies, which it shares. */
const copy = (): string => {
	const folder = mkdtempSync(path.join(tmpdir(), "gates-"));
	copies.push(folder);
	const list = spawnSync("git", ["ls-files", "-co", "--exclude-standard"], { encoding: "utf8" });
	const parts = new Set(
		list.stdout
			.split("\n")
			.map((file) => file.split("/")[0]!)
			.filter((part) => part !== ""),
	);
	for (const part of [...parts, ".cloudflare/output"]) {
		cpSync(path.join(ROOT, part), path.join(folder, part), { recursive: true });
	}
	symlinkSync(path.join(ROOT, "node_modules"), path.join(folder, "node_modules"));
	return folder;
};

interface Result {
	readonly code: number;
	readonly output: string;
}
const run = async (cwd: string, command: string, args: readonly string[]): Promise<Result> => {
	const child = spawn(command, args, {
		cwd,
		// The commit that CI compares with is not in a copy of the repository.
		env: { ...process.env, NO_COLOR: "1", BASE_SHA: "" },
	});
	let output = "";
	child.stdout.on("data", (text: Buffer) => {
		output += text.toString();
	});
	child.stderr.on("data", (text: Buffer) => {
		output += text.toString();
	});
	const [code] = (await once(child, "close")) as [number | null];
	return { code: code ?? 1, output };
};

const replace = (folder: string, file: string, from: string, to: string): void => {
	const text = readFileSync(path.join(folder, file), "utf8");
	expect(text.split(from), `"${from}" in ${file}`).toHaveLength(2);
	writeFileSync(
		path.join(folder, file),
		text.replace(from, () => to),
	);
};
const append = (folder: string, file: string, text: string): void => {
	appendFileSync(path.join(folder, file), text);
};

interface Fault {
	readonly name: string;
	readonly plant: (folder: string) => void;
	readonly gate: readonly [string, ...string[]];
	readonly says: RegExp;
}
const expectFound = async ({ plant, gate: [command, ...args], says }: Fault): Promise<void> => {
	const folder = copy();
	plant(folder);
	const { code, output } = await run(folder, command, args);
	expect(output).toMatch(says);
	expect(code, output).not.toBe(0);
};

describe("SHIP-03 tools from this repository find", () => {
	const faults: readonly Fault[] = [
		{
			name: "a file that is not formatted",
			plant: (folder) => {
				append(folder, "src/domain/spectrum.ts", "\n\n\nexport   const x=1\n");
			},
			gate: ["bunx", "vp", "fmt", "--check"],
			says: /domain\/spectrum\.ts/u,
		},
		{
			name: "a promise that nobody waits for",
			plant: (folder) => {
				append(folder, "src/server/security.ts", "\nfetch('https://a.example');\n");
			},
			gate: ["bunx", "vp", "lint", "src/server/security.ts"],
			says: /no-floating-promises/u,
		},
		{
			name: "a wrong type",
			plant: (folder) => {
				append(folder, "src/domain/spectrum.ts", "\nexport const x: string = 1;\n");
			},
			gate: ["bunx", "tsc", "--noEmit"],
			says: /spectrum\.ts.*TS2322/u,
		},
		{
			name: "a message that one language lacks",
			plant: (folder) => {
				const file = path.join(folder, "messages/zh.json");
				const all = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
				delete all["light_title"];
				writeFileSync(file, JSON.stringify(all));
			},
			gate: ["bunx", "vp", "test", "run", "--config", "config/vitest.config.ts", "messages"],
			says: /light_title/u,
		},
		{
			name: "code that nobody uses",
			plant: (folder) => {
				append(folder, "src/domain/spectrum.ts", "\nexport const unused = 1;\n");
			},
			gate: ["bun", "run", "knip"],
			says: /unused.*src\/domain\/spectrum\.ts/u,
		},
		{
			name: "a domain that knows the server",
			plant: (folder) => {
				append(folder, "src/domain/spectrum.ts", '\nexport * from "../server/limiter.ts";\n');
			},
			gate: ["bun", "run", "deps"],
			says: /domain\/spectrum\.ts → src\/server\/limiter\.ts/u,
		},
		{
			name: "copied code",
			plant: (folder) => {
				cpSync(
					path.join(folder, "src/server/writing.ts"),
					path.join(folder, "src/server/again.ts"),
				);
			},
			gate: ["bun", "run", "copies"],
			says: /src\/server\/(?:again|writing)\.ts/u,
		},
		{
			name: "API-02 a contract that was changed without its description",
			plant: (folder) => {
				replace(folder, "src/server/contract.ts", "maximum: 600_000", "maximum: 1");
			},
			gate: ["bun", "run", "openapi:check"],
			says: /does not match/u,
		},
		{
			name: "a specification without a scenario",
			plant: (folder) => {
				append(
					folder,
					"openspec/changes/launch-homepage/specs/delivery/spec.md",
					"\n### Requirement: Empty\n\nThe system MUST do this.\n",
				);
			},
			gate: ["bunx", "openspec", "validate", "--all", "--strict"],
			says: /scenario/iu,
		},
		{
			name: "SHIP-06 a migration that removes a table",
			plant: (folder) => {
				writeFileSync(path.join(folder, "migrations/0002_gone.sql"), "DROP TABLE visit;\n");
			},
			gate: ["bun", "run", "migrations"],
			says: /DROP TABLE visit/u,
		},
		{
			name: "SHIP-06 no migrations at all",
			plant: (folder) => {
				rmSync(path.join(folder, "migrations"), { recursive: true });
			},
			gate: ["bun", "run", "migrations"],
			says: /exited with code 1/u,
		},
		{
			name: "a rollout that does not know what to roll out",
			plant: () => {},
			gate: [
				"env",
				"-u",
				"VERSION_TAG",
				"SITE_URL=https://example.com",
				"bun",
				"scripts/rollout.ts",
			],
			says: /SITE_URL and VERSION_TAG are needed/u,
		},
	];

	it.concurrent.each(faults)("$name", expectFound);
});

describe("SHIP-03 SHIP-04 the API's tests find", () => {
	const gate = [
		"bunx",
		"vp",
		"test",
		"run",
		"--config",
		"config/vitest.config.ts",
		"--project",
		"worker",
		"--project",
		"unit",
		// None of these faults is in the owner's part, whose tests take longer than all the others.
		...["admin", "gate", "google", "passkey"].flatMap((name) => [
			"--exclude",
			`tests/worker/${name}.test.ts`,
		]),
	] as [string, ...string[]];
	const change = (name: string, file: string, from: string, to: string): Fault => ({
		name,
		plant: (folder) => {
			replace(folder, `src/server/${file}`, from, to);
		},
		gate,
		says: /Tests {2}[1-9]\d* failed|Failed Suites/u,
	});

	it.concurrent.each([
		change(
			"a second visit that counts twice",
			"spectrum-store.ts",
			"count = count - 1",
			"count = count",
		),
		change(
			"a change of light that is not kept",
			"spectrum-store.ts",
			"nm = excluded.nm",
			"nm = nm",
		),
		change(
			"a visitor's address in the database",
			"spectrum-store.ts",
			"`${salt}:${address}`",
			"address",
		),
		change(
			"a salt that is replaced",
			"spectrum-store.ts",
			"ON CONFLICT DO NOTHING",
			"ON CONFLICT DO UPDATE SET value = excluded.value",
		),
		change(
			"visitors that are never forgotten",
			"spectrum-store.ts",
			"DELETE FROM visit WHERE day <",
			"DELETE FROM visit WHERE day = 'x' AND day <",
		),
		change(
			"salts that are never forgotten",
			"spectrum-store.ts",
			"DELETE FROM salt WHERE day <",
			"DELETE FROM salt WHERE day = 'x' AND day <",
		),
		change("empty colours in the answer", "spectrum-store.ts", "WHERE count > 0 ", ""),
		change(
			"a limiter that lets everyone through",
			"handlers.ts",
			"if (!(yield* limiter.allows(`${purpose}:${from}`)))",
			"if (false)",
		),
		change(
			"a limiter that closes the site when it breaks",
			"limiter.ts",
			"Succeed(() => true)",
			"Succeed(() => false)",
		),
		change(
			"an error that tells too much",
			"handlers.ts",
			"Effect.mapError(() => new Unavailable({})),\n\t);",
			"Effect.orDie,\n\t);",
		),
		change("a blog that is asked every time", "writing.ts", "now < until", "now > until"),
		change(
			"a blog that is not left alone after a failure",
			"writing.ts",
			"until: now + REST_MS",
			"until: 0",
		),
		change("old posts first", "feed.ts", "b.time - a.time", "a.time - b.time"),
		change(
			"half a feed that is read as an empty one",
			"feed.ts",
			"SyntaxValidator.validate(xml);",
			"",
		),
		change("a page that may be framed", "security.ts", "\"frame-ancestors 'none'\",", ""),
		change(
			"a script without a nonce",
			"security.ts",
			"'nonce-${nonce}' 'strict-dynamic'",
			"'self' 'unsafe-inline'",
		),
	])("$name", expectFound);
});

const has = (tool: string): boolean => spawnSync("which", [tool]).status === 0;
/** On a machine without the scanners their tests are left out. CI sets NEED_SCANNERS. */
const without = (tool: string): boolean => process.env["NEED_SCANNERS"] === undefined && !has(tool);

describe("SHIP-03 scanners find", () => {
	const semgrep = (code: string, rule: string, file = "src/server/planted.ts"): Fault => ({
		name: rule,
		plant: (folder) => {
			writeFileSync(path.join(folder, file), code);
		},
		gate: [
			"semgrep",
			"scan",
			"--config",
			"config/semgrep.yml",
			"--metrics",
			"off",
			"--error",
			"--no-git-ignore",
			".",
		],
		says: new RegExp(rule, "u"),
	});

	it
		.skipIf(without("semgrep"))
		.each([
			semgrep(
				"export const a = (r: Request) => r.headers.get('X-Forwarded-For');\n",
				"address-of-a-visitor",
			),
			semgrep(
				"export const a = (e: Element, t: string) => { e.innerHTML = t; };\n",
				"markup-from-text",
			),
			semgrep(
				"export const a = (t: string) => <p dangerouslySetInnerHTML={{ __html: t }} />;\n",
				"markup-from-text",
				"src/ui/planted.tsx",
			),
			semgrep(
				"export const a = (db: D1Database, t: string) => db.prepare(`SELECT ${t} FROM x`);\n",
				"sql-from-text",
			),
			semgrep("export const a = (r: Request) => Response.redirect(r.url, 302);\n", "open-redirect"),
			semgrep("export const token = Math.random();\n", "weak-random"),
		])("Semgrep: $name", expectFound);

	const secret = (name: string, text: string, rule: string): Fault => ({
		name,
		plant: (folder) => {
			writeFileSync(path.join(folder, "src/planted.ts"), text);
		},
		gate: [
			"gitleaks",
			"dir",
			"src",
			"--config",
			"config/gitleaks.toml",
			"--no-banner",
			"--verbose",
			"--redact",
		],
		says: new RegExp(rule, "u"),
	});
	// Put together here, so that this file itself is clean.
	it
		.skipIf(without("gitleaks"))
		.each([
			secret(
				"a GitHub token",
				`const t = "ghp_aB3dE6gH9jK2mN5pQ8rS1tU4vW7xY0zA1bC4";`,
				"github-pat",
			),
			secret("a phone number", `call 13812345678`, "phone"),
			secret("a private address", `mail someone@private-mail.net`, "other-email"),
			secret("a folder of a real person", `see /Users/someone/notes`, "home"),
		])("Gitleaks: SHELL-13 $name", expectFound);

	it.skipIf(without("gitleaks"))(
		"SHELL-13 Gitleaks finds nothing in the source itself",
		async () => {
			const { code, output } = await run(ROOT, "gitleaks", [
				"dir",
				"src",
				"--config",
				"config/gitleaks.toml",
				"--no-banner",
				"--redact",
			]);
			expect(code, output).toBe(0);
		},
	);

	it.skipIf(without("osv-scanner")).each<Fault>([
		{
			name: "a package with a known hole",
			plant: (folder) => {
				writeFileSync(
					path.join(folder, "package-lock.json"),
					JSON.stringify({
						lockfileVersion: 3,
						packages: { "node_modules/lodash": { version: "4.17.15", license: "MIT" } },
					}),
				);
			},
			gate: ["osv-scanner", "scan", "source", "--lockfile", "package-lock.json"],
			says: /GHSA-/u,
		},
		{
			name: "a licence that we did not accept",
			plant: () => {},
			gate: [
				...(["osv-scanner", "scan", "source", "--lockfile", "bun.lock"] as const),
				...["--config", "config/osv-scanner.toml", "--licenses=MIT"],
			],
			says: /Apache-2\.0/u,
		},
	])("OSV-Scanner: $name", expectFound);

	it.skipIf(without("actionlint"))("actionlint: a workflow that cannot work", () =>
		expectFound({
			name: "",
			plant: (folder) => {
				cpSync(path.join(ROOT, ".github"), path.join(folder, ".github"), { recursive: true });
				replace(
					folder,
					".github/workflows/ci.yml",
					"matrix.device }}\n        run",
					"matrix.devise }}\n        run",
				);
			},
			gate: ["actionlint", ".github/workflows/ci.yml"],
			says: /property "devise" is not defined/u,
		}),
	);

	it.skipIf(without("zizmor"))("zizmor: text from a stranger in a script", () =>
		expectFound({
			name: "",
			plant: (folder) => {
				writeFileSync(
					path.join(folder, "planted.yml"),
					"name: a\non: pull_request\npermissions: {}\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo ${{ github.event.pull_request.title }}\n",
				);
			},
			gate: ["zizmor", "--offline", "planted.yml"],
			says: /template-injection/u,
		}),
	);

	it.skipIf(without("oasdiff"))("API-03 oasdiff: a field that others rely on is gone", () =>
		expectFound({
			name: "",
			plant: (folder) => {
				const description = JSON.parse(readFileSync("openapi.json", "utf8")) as {
					components: { schemas: { Spectrum: { required: string[]; properties: object } } };
				};
				const { Spectrum } = description.components.schemas;
				Spectrum.required = ["counts"];
				Reflect.deleteProperty(Spectrum.properties, "total");
				writeFileSync(path.join(folder, "new.json"), JSON.stringify(description));
			},
			gate: ["oasdiff", "breaking", "openapi.json", "new.json", "--fail-on", "ERR"],
			says: /total/u,
		}),
	);

	it.skipIf(without("schemathesis"))(
		"Schemathesis: an answer that is not in the contract",
		async () => {
			const server = createServer((_request, response) => {
				response.writeHead(200, { "content-type": "application/json" });
				response.end('{"status":1}');
			});
			server.listen(0, "127.0.0.1");
			await once(server, "listening");
			const { port } = server.address() as AddressInfo;
			try {
				const { code, output } = await run(ROOT, "schemathesis", [
					"--config-file",
					"config/schemathesis.toml",
					"run",
					"openapi.json",
					"--url",
					`http://127.0.0.1:${port}`,
					"--max-examples",
					"2",
				]);
				expect(output).toMatch(/violates schema/u);
				expect(code).not.toBe(0);
			} finally {
				server.close();
			}
		},
	);

	it.skipIf(without("k6"))("k6: a site that does not answer", () =>
		expectFound({
			name: "",
			plant: () => {},
			gate: [
				"k6",
				"run",
				"--env",
				"SITE=http://127.0.0.1:1",
				"--vus",
				"1",
				"--duration",
				"1s",
				"tests/load/home.ts",
			],
			says: /thresholds on metrics .* have been crossed/u,
		}),
	);
});
