import { cloudflare } from "@cloudflare/vite-plugin";
import stylex from "@stylexjs/unplugin";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { wgslVitePlugin } from "@vgpu/wgsl/loader-vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite-plus";

export default defineConfig({
	resolve: { tsconfigPaths: true },
	plugins: [
		wgslVitePlugin(),
		stylex.vite({ useCSSLayers: true }),
		cloudflare({ viteEnvironment: { name: "ssr" } }),
		tanstackStart({ prerender: { enabled: true, crawlLinks: true, failOnError: true } }),
		react(),
	],
});
