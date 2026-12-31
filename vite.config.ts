import { cloudflare } from "@cloudflare/vite-plugin";
import { paraglideVitePlugin } from "@inlang/paraglide-js";
import stylex from "@stylexjs/unplugin";
import tailwind from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { wgslVitePlugin } from "@vgpu/wgsl/loader-vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite-plus";

import { fmt, lint } from "./config/quality.ts";

export default defineConfig({
	fmt,
	lint,
	resolve: { tsconfigPaths: true },
	plugins: [
		paraglideVitePlugin({
			project: "./project.inlang",
			outdir: "./src/paraglide",
			outputStructure: "message-modules",
			emitTsDeclarations: true,
			// The address decides. The cookie is here so that a choice made on any page is kept.
			strategy: ["url", "cookie", "baseLocale"],
			routeStrategies: [
				// Without this, the rule for the front page would count for its Chinese address too.
				{ match: "/zh{/}?", strategy: ["url", "cookie", "baseLocale"] },
				// Whoever comes to the front page gets their own language, unless they chose one.
				{
					match: "/",
					strategy: ["custom-link", "cookie", "preferredLanguage", "url", "baseLocale"],
				},
			],
			cookieSameSite: "lax",
			cookieSecure: "auto",
			urlPatterns: [
				// The front page on its own, so that it has one address in each language.
				{
					pattern: "/",
					localized: [
						["zh", "/zh"],
						["en", "/"],
					],
				},
				{
					pattern: "/:path(.*)?",
					localized: [
						["zh", "/zh/:path(.*)?"],
						["en", "/:path(.*)?"],
					],
				},
			],
		}),
		wgslVitePlugin(),
		stylex.vite({ useCSSLayers: true }),
		tailwind(),
		cloudflare({ viteEnvironment: { name: "ssr" } }),
		tanstackStart(),
		react(),
	],
});
