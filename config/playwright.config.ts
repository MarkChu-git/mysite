import { fileURLToPath } from "node:url";

import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env["PORT"] ?? 5200);
const CI = process.env["CI"] !== undefined;
/** For machines that have a browser already. */
const path = process.env["CHROMIUM_PATH"];
/** The browser that people have, not the smaller one that Playwright takes without a window. */
const executable = path === undefined ? { channel: "chromium" } : { executablePath: path };

/** Software WebGPU that also reaches the page, on a machine without a graphics card. */
const WEBGPU = [
	"--enable-unsafe-webgpu",
	"--use-vulkan=swiftshader",
	"--use-angle=vulkan",
	"--enable-features=Vulkan",
	"--use-webgpu-adapter=swiftshader",
	"--ignore-gpu-blocklist",
];

const root = fileURLToPath(new URL("..", import.meta.url));

export default defineConfig({
	testDir: `${root}tests/e2e`,
	outputDir: `${root}test-results`,
	snapshotPathTemplate: "{testDir}/__snapshots__/{projectName}/{arg}{ext}",
	fullyParallel: true,
	forbidOnly: CI,
	// A test that passes only the second time is a fault to find, not to repeat.
	retries: 0,
	workers: CI ? "100%" : 3,
	reporter: CI ? [["github"], ["html", { open: "never" }]] : "line",
	timeout: 45_000,
	expect: {
		timeout: 10_000,
		toHaveScreenshot: { animations: "disabled", threshold: 0.05, maxDiffPixelRatio: 0.015 },
	},
	use: {
		baseURL: `http://localhost:${PORT}`,
		trace: CI ? "retain-on-failure" : "off",
	},
	projects: [
		{
			name: "desktop",
			testIgnore: /graphics|lanyard/u,
			use: {
				...devices["Desktop Chrome"],
				viewport: { width: 1440, height: 900 },
				launchOptions: executable,
			},
		},
		{
			name: "phone",
			testIgnore: /graphics|lanyard/u,
			use: { ...devices["Pixel 7"], launchOptions: executable },
		},
		{
			name: "graphics",
			testMatch: /graphics|lanyard/u,
			timeout: 120_000,
			// One picture at a time: software rendering uses every core it gets.
			workers: 1,
			use: {
				...devices["Desktop Chrome"],
				viewport: { width: 960, height: 600 },
				launchOptions: { ...executable, args: WEBGPU },
			},
		},
		...(process.env["BROWSERS"] === "all"
			? [
					{ name: "firefox", testMatch: /page|summary/u, use: { ...devices["Desktop Firefox"] } },
					{ name: "webkit", testMatch: /page|summary/u, use: { ...devices["Desktop Safari"] } },
				]
			: []),
	],
	webServer: {
		command: `bun run preview --port ${PORT}`,
		cwd: root,
		url: `http://localhost:${PORT}/api/health`,
		reuseExistingServer: !CI,
		timeout: 60_000,
	},
});
