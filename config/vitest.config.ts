import { fileURLToPath } from "node:url";

import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vite-plus";

const root = fileURLToPath(new URL("..", import.meta.url));
const node = { root, resolve: { tsconfigPaths: true } } as const;

/** One project per kind of test, so that CI can run them side by side. */
export default defineConfig({
	root,
	test: {
		projects: [
			{ ...node, test: { name: "unit", include: ["tests/unit/**/*.test.ts"] } },
			{
				...node,
				test: {
					name: "property",
					include: ["tests/property/**/*.test.ts"],
					testTimeout: 120_000,
				},
			},
			{
				...node,
				test: { name: "gates", include: ["tests/gates/**/*.test.ts"], testTimeout: 90_000 },
			},
			{
				...node,
				test: { name: "formal", include: ["tests/formal/**/*.test.ts"], testTimeout: 600_000 },
			},
			{
				root,
				resolve: {
					tsconfigPaths: true,
					alias: {
						"@tanstack/react-start/server-entry": `${root}tests/worker/stubs/pages.ts`,
					},
				},
				plugins: [
					cloudflareTest(async () => ({
						config: "./cloudflare.config.ts",
						miniflare: {
							bindings: { MIGRATIONS: await readD1Migrations(`${root}migrations`) },
						},
					})),
				],
				test: { name: "worker", include: ["tests/worker/**/*.test.ts"] },
			},
		],
		coverage: {
			provider: "v8",
			include: [
				"src/domain/**",
				"src/server/feed.ts",
				"src/server/github.ts",
				"src/scene/lifecycle.ts",
				"src/scene/grains/motion.ts",
			],
			thresholds: { lines: 100, functions: 100, statements: 100, branches: 95 },
			reporter: ["text", "lcov"],
			reportsDirectory: "coverage",
		},
	},
});
