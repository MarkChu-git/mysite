import { test as base, expect, type Page } from "@playwright/test";

export { expect };

const POSTS = {
	posts: [
		{ title: "Newest", href: "https://me.markchu.work/posts/newest", date: "2026-12-20" },
		{ title: "Middle", href: "https://me.markchu.work/posts/middle", date: "2026-11-02" },
		{ title: "Oldest", href: "https://me.markchu.work/posts/oldest", date: "2026-10-01" },
	],
};
const SPECTRUM = {
	total: 12,
	counts: [
		{ nm: 450, count: 1 },
		{ nm: 610, count: 2 },
	],
};

interface Fixtures {
	/** The API's answers, which a test can change. */
	readonly api: { writing: unknown; spectrum: unknown };
	/** Everything that went wrong in the browser. The test fails if this is not empty at the end. */
	readonly problems: string[];
}

/** A page with fixed answers from the API, which fails on any error or broken security policy. */
export const test = base.extend<Fixtures>({
	api: async ({}, use) => {
		await use({ writing: POSTS, spectrum: SPECTRUM });
	},
	problems: async ({}, use) => {
		const problems: string[] = [];
		await use(problems);
		expect(problems, "errors in the browser").toStrictEqual([]);
	},
	page: async ({ page, api, problems }, use) => {
		page.on("pageerror", (error) => problems.push(`${error.name}: ${error.message}`));
		page.on("console", (message) => {
			// Chrome reports every answer above 399 here. Tests that expect one look at the page.
			if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) {
				problems.push(message.text());
			}
		});
		await page.route("**/api/writing", (route) => route.fulfill({ json: api.writing }));
		await page.route("**/api/spectrum", (route) => route.fulfill({ json: api.spectrum }));
		await use(page);
	},
});

/** Waits until React has taken over the first screen, so that clicks and keys count. */
export const open = async (page: Page, path = "/") => {
	await page.goto(path);
	await page.waitForFunction(() => {
		const button = document.querySelector("main section button");
		return button !== null && Object.keys(button).some((key) => key.startsWith("__reactProps"));
	});
};

/** Puts a part of the page at the top of the window, or as near to it as it gets. */
export const goTo = async (page: Page, id: "light" | "contact") => {
	const part = page.locator(`#${id}`);
	// What loads on the way changes where the part is, so this goes there until it stays.
	await expect(async () => {
		const place = () => part.evaluate((element) => element.getBoundingClientRect().top + scrollY);
		await part.evaluate((element) => {
			element.scrollIntoView({ behavior: "instant" });
		});
		const before = await place();
		await page.waitForTimeout(150);
		expect(await place()).toBe(before);
		await expect(part).toBeInViewport();
	}).toPass();
};

/** Opens the card with the projects, and waits until it has arrived. */
export const openProjects = async (page: Page) => {
	await page.getByRole("main").getByRole("button", { name: "build things" }).click();
	await expect(page.locator("#projects")).toHaveCSS("opacity", "1");
};

/** Scrolls through the page so that every part has loaded, and comes back. */
export const visitAll = async (page: Page) => {
	for (const place of [0.2, 0.4, 0.6, 0.8, 1, 0]) {
		await page.evaluate((part) => {
			scrollTo({ top: document.body.scrollHeight * part, behavior: "instant" });
		}, place);
		// A part of the page that is left before React has taken it over never asks for its data.
		await page.waitForFunction(() =>
			[...document.querySelectorAll("main section h2")]
				.filter((title) => {
					const { top, bottom } = title.getBoundingClientRect();
					return bottom > 0 && top < innerHeight;
				})
				.every((title) => Object.keys(title).some((key) => key.startsWith("__reactFiber"))),
		);
		await page.waitForTimeout(150);
	}
};
