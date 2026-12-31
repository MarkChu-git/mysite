import { bindings, defineConfig, triggers } from "cf/config";

/** Names the database that `cf dev` and the tests keep on this machine. It exists nowhere else. */
const LOCAL_DATABASE = "00000000-0000-4000-8000-000000000001";

export default defineConfig(({ mode }) => {
	// Without an ID, the first deployment creates the database by name.
	const id = process.env["D1_DATABASE_ID"] ?? (mode === "production" ? undefined : LOCAL_DATABASE);
	return {
		worker: {
			name: "mysite",
			compatibilityDate: "2026-12-01",
			compatibilityFlags: ["nodejs_compat"],
			entrypoint: "./src/server.ts",
			observability: { logs: { enabled: true }, traces: { enabled: true } },
			// Forgets old visitors, and asks GitHub what is new.
			triggers: [triggers.scheduled({ schedule: "*/10 * * * *" })],
			env: {
				DB: bindings.d1({ name: "mysite", ...(id !== undefined && { id }) }),
				LIMITER: bindings.rateLimit({ namespace: "1001", simple: { limit: 60, period: 60 } }),
				// A deployment fails without the secrets that it names, so they are named once they are there.
				...(process.env["LIVE_HISTORY"] === "true" && { GITHUB_TOKEN: bindings.secret() }),
				...(process.env["ADMIN_ENABLED"] === "true" && {
					BETTER_AUTH_SECRET: bindings.secret(),
					GITHUB_CLIENT_ID: bindings.secret(),
					GITHUB_CLIENT_SECRET: bindings.secret(),
					ANALYTICS_TOKEN: bindings.secret(),
				}),
			},
		},
	};
});
