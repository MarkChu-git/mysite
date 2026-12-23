import { fileURLToPath } from "node:url";

import { defineConfig } from "vite-plus";

/** Only the fast tests of what Stryker changes. */
export default defineConfig({
	root: fileURLToPath(new URL("..", import.meta.url)),
	resolve: { tsconfigPaths: true },
	test: {
		include: [
			"tests/unit/**/*.test.ts",
			"tests/property/**/*.test.ts",
			"tests/gates/{own,ci}.test.ts",
		],
		testTimeout: 60_000,
	},
});
