import { cloudflare } from "@cloudflare/vite-plugin";
import { paraglideVitePlugin } from "@inlang/paraglide-js";
import stylex from "@stylexjs/unplugin";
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
			strategy: ["url", "baseLocale"],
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
		cloudflare({ viteEnvironment: { name: "ssr" } }),
		// The rules are few, and a page that brings them along is drawn one round trip earlier.
		tanstackStart({ server: { build: { inlineCss: true } } }),
		react(),
	],
});
