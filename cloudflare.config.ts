import { bindings, defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "mysite",
		compatibilityDate: "2026-12-01",
		compatibilityFlags: ["nodejs_compat"],
		entrypoint: "./src/server.ts",
		observability: { enabled: true },
		env: { DB: bindings.d1({ name: "mysite" }) },
	},
});
