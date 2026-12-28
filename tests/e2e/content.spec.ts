/** The editor of the site's own content, with a server that is made up but keeps the real rules. */
import type { Page } from "@playwright/test";

import en from "../../messages/en.json" with { type: "json" };
import zh from "../../messages/zh.json" with { type: "json" };
import { merge } from "../../src/domain/content-rules.ts";
import type { Content, Desk, Edits, Revision, Texts } from "../../src/domain/content.ts";
import { mayFollow } from "../../src/domain/revisions.ts";
import { expect, test } from "./setup.ts";

const textsOf = (messages: typeof en | typeof zh): Texts => ({
	page_title: messages.page_title,
	page_description: messages.page_description,
	summary: messages.summary,
	mark_note: messages.mark_note,
	projects_title: messages.projects_title,
	grains_title: messages.grains_title,
	grains_detail: messages.grains_detail,
	grains_source: messages.grains_source,
	light_title: messages.light_title,
	contact_title: messages.contact_title,
});
const BASE: Content = {
	texts: { en: textsOf(en), zh: textsOf(zh) },
	links: {
		blog: "https://blog.site.test",
		github: "https://github.com/me",
		linkedin: "https://www.linkedin.com/in/me",
		email: "me@site.test",
	},
	projects: ["one", "two", "three"].map((id) => ({
		id,
		name: `Project ${id}`,
		href: `https://site.test/${id}`,
		about: { en: `About ${id}`, zh: `项目 ${id}` },
		isShown: true,
	})),
};

interface Sent {
	readonly from: number;
	readonly edits?: Edits;
	readonly revision?: number;
}

/** A server with a memory. `status` makes the next writes fail. */
const serve = async (page: Page, first: readonly Edits[] = []) => {
	const history: Revision[] = [];
	const publish = (edits: Edits, restores: number | null = null) => {
		const revision = history.length + 1;
		history.unshift({ revision, at: "2026-12-28T10:00:00Z", restores, edits });
	};
	for (const edits of first) {
		publish(edits);
	}
	const server = {
		sent: [] as Sent[],
		status: 200,
		publish,
		/** Whether an answer gets lost after the save was made. */
		losesAnswer: false,
	};
	const desk = (): Desk => ({
		revision: history.length,
		edits: history[0]?.edits ?? {},
		isShown: true,
		base: BASE,
		history,
	});
	await page.route("**/api/admin/**", (route) => {
		const request = route.request();
		const { pathname } = new URL(request.url());
		if (pathname === "/api/admin/me") {
			return route.fulfill({ json: { isOwner: true } });
		}
		if (!pathname.startsWith("/api/admin/content")) {
			return route.fulfill({ status: 502, json: {} });
		}
		if (request.method() === "GET") {
			return route.fulfill({ json: desk() });
		}
		const sent = request.postDataJSON() as Sent;
		server.sent.push(sent);
		if (server.status !== 200) {
			return route.fulfill({ status: server.status, json: {} });
		}
		if (!mayFollow(history.length, sent.from)) {
			return route.fulfill({ status: 409, json: {} });
		}
		const { revision = null } = sent;
		publish(sent.edits ?? history.find((one) => one.revision === revision)?.edits ?? {}, revision);
		if (server.losesAnswer) {
			server.losesAnswer = false;
			return route.abort();
		}
		return route.fulfill({ json: desk() });
	});
	return server;
};

const openEditor = async (page: Page) => {
	await page.goto("/admin?tab=content");
	await expect(page.getByRole("button", { name: "发布", exact: true })).toBeVisible();
};
const field = (page: Page, name: string) => page.getByRole("textbox", { name, exact: true });
const submit = (page: Page) => page.getByRole("button", { name: "发布", exact: true });
const HELLO = "联系标题（英文）";

test("ADMIN-30 says next to a field what is wrong, and publishes nothing until it is right", async ({
	page,
}) => {
	const server = await serve(page);
	await openEditor(page);
	await expect(submit(page)).toBeDisabled();

	const title = field(page, HELLO);
	await title.fill("Write to me.");
	await expect(title).toHaveAccessibleDescription("标题结尾不加句号");
	await expect(title).toHaveAttribute("aria-invalid", "true");
	await expect(submit(page)).toBeDisabled();
	await title.fill("");
	await expect(title).toHaveAccessibleDescription("这里不能空着");
	await title.fill("Write to me");
	await expect(title).toHaveAccessibleDescription("");

	const summary = field(page, "英文");
	await summary.fill("Hi, I only have words");
	await expect(summary).toHaveAccessibleDescription(/^少了 \{#\w+\}，原文里有$/u);
	await summary.fill(en.summary);

	const blog = field(page, "博客");
	await blog.fill("http://blog.site.test");
	await expect(blog).toHaveAccessibleDescription("要填 https:// 开头的完整地址");
	await expect(page.getByRole("status")).toHaveText("有 1 处要改");
	await blog.fill("https://blog.site.test/new");
	await expect(page.getByRole("status")).toHaveText("2 处改动没发布");

	await submit(page).click();
	await expect(page.getByRole("status")).toHaveText("已发布，一分钟内生效");
	expect(server.sent).toStrictEqual([
		{
			from: 0,
			edits: {
				texts: { en: { contact_title: "Write to me" } },
				links: { blog: "https://blog.site.test/new" },
			},
		},
	]);
	await expect(submit(page)).toBeDisabled();
});

test("ADMIN-31 shows both languages, a preview, and the characters that the font does not have", async ({
	page,
}) => {
	await serve(page);
	await openEditor(page);
	const preview = page.getByRole("figure", { name: "英文预览" });
	await expect(field(page, "英文")).toHaveValue(en.summary);
	await expect(field(page, "中文")).toHaveValue(zh.summary);
	await expect(preview).not.toContainText("{");
	await field(page, "英文").fill(`<b>Hey</b> ${en.summary}`);
	// Text, never HTML.
	await expect(preview).toContainText("<b>Hey</b>");
	await expect(preview.locator("b")).toHaveCount(0);

	const title = field(page, "联系标题（中文）");
	await expect(title).toHaveAccessibleDescription("");
	await title.fill(`${zh.contact_title}龘`);
	await expect(title).toHaveAccessibleDescription("字体缺字：龘");
	// It is only good to know.
	await expect(submit(page)).toBeEnabled();
	expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("ADMIN-32 adds, moves, hides and removes projects", async ({ page }) => {
	const server = await serve(page);
	await openEditor(page);
	const projects = page.getByRole("list").filter({ has: page.getByLabel("名字") });
	const items = projects.locator("> li");
	await expect(items).toHaveCount(3);
	await expect(page.getByRole("button", { name: /^删掉/u })).toHaveCount(0);

	await page.getByRole("button", { name: "加一个项目" }).click();
	await expect(items).toHaveCount(4);
	const added = page.getByRole("listitem", { name: "新项目" });
	await expect(added.getByLabel("名字")).toHaveAccessibleDescription("这里不能空着");
	await expect(added.locator("svg").first()).toBeVisible();
	await added.getByLabel("名字").fill("Kite");
	const kite = page.getByRole("listitem", { name: "Kite" });
	await kite.getByLabel("地址").fill("https://kite.test");
	await kite.getByLabel("一句话介绍（英文）").fill("Flies");
	await kite.getByLabel("一句话介绍（中文）").fill("会飞");
	await page.getByRole("button", { name: "把 Kite 往后移" }).click();
	await expect(items.nth(1)).toHaveAccessibleName("Kite");
	await expect(items.nth(1).getByLabel("地址")).toHaveValue("https://kite.test");
	await page.getByRole("listitem", { name: "Project two" }).getByLabel("显示").uncheck();

	await submit(page).click();
	await expect(page.getByRole("status")).toHaveText("已发布，一分钟内生效");
	const { edits } = server.sent[0]!;
	const id = edits!.added![0]!.id;
	expect(edits).toStrictEqual({
		projects: [{ id: "two", isShown: false }],
		added: [
			{
				id,
				name: "Kite",
				href: "https://kite.test",
				about: { en: "Flies", zh: "会飞" },
				isShown: true,
			},
		],
		order: ["one", id, "two", "three"],
	});
	expect(merge(BASE, edits!).projects.map(({ name }) => name)).toStrictEqual([
		"Project one",
		"Kite",
		"Project two",
		"Project three",
	]);

	for (const name of ["Project one", "Kite", "Project three"]) {
		await page.getByRole("listitem", { name }).getByLabel("显示").uncheck();
	}
	await expect(page.getByText("至少要显示一个项目")).toBeVisible();
	await page.getByRole("button", { name: "删掉 Kite" }).click();
	await expect(items).toHaveCount(3);
	await page.getByRole("button", { name: "放弃改动" }).click();
	await expect(items).toHaveCount(4);
});

test("ADMIN-32 brings back what was published before", async ({ page }) => {
	const server = await serve(page, [
		{ texts: { en: { contact_title: "First" } } },
		{ texts: { en: { contact_title: "Second" } } },
	]);
	await openEditor(page);
	await expect(field(page, HELLO)).toHaveValue("Second");
	await page.getByText("改动", { exact: true }).first().click();
	await expect(page.getByRole("definition").filter({ hasText: "Second" })).toBeVisible();

	// Not over something that is not published yet.
	await field(page, HELLO).fill("Third");
	await expect(page.getByRole("button", { name: "恢复第 1 版" })).toBeDisabled();
	await page.getByRole("button", { name: "放弃改动" }).click();

	await page.getByRole("button", { name: "恢复第 1 版" }).click();
	await expect(field(page, HELLO)).toHaveValue("First");
	await expect(page.getByText("恢复自第 1 版")).toBeVisible();
	await page.getByRole("button", { name: "恢复原文" }).click();
	await expect(field(page, HELLO)).toHaveValue(en.contact_title);
	expect(server.sent).toStrictEqual([
		{ from: 2, revision: 1 },
		{ from: 3, revision: 0 },
	]);
});

test("ADMIN-33 shows what somebody else published, and asks which one stays", async ({ page }) => {
	const server = await serve(page);
	await openEditor(page);
	await field(page, HELLO).fill("Mine");
	server.publish({ texts: { en: { contact_title: "Theirs" } } });
	await submit(page).click();
	const alert = page.getByRole("alert").filter({ hasText: "第 1 版" });
	await expect(alert).toContainText("Theirs");
	await expect(field(page, HELLO)).toHaveValue("Mine");
	await expect(submit(page)).toBeDisabled();

	await page.getByRole("button", { name: "用我的" }).click();
	await expect(alert).toBeHidden();
	server.publish({ texts: { en: { contact_title: "Theirs again" } } });
	await submit(page).click();
	await expect(page.getByRole("alert").filter({ hasText: "第 2 版" })).toContainText(
		"Theirs again",
	);
	await page.getByRole("button", { name: "用那一版" }).click();
	await expect(field(page, HELLO)).toHaveValue("Theirs again");
	await expect(submit(page)).toBeDisabled();
	expect(server.sent.map(({ from }) => from)).toStrictEqual([0, 1]);
});

test("ADMIN-33 knows its own save when the answer was lost", async ({ page }) => {
	const server = await serve(page);
	await openEditor(page);
	await field(page, HELLO).fill("Mine");
	server.losesAnswer = true;
	await submit(page).click();
	await expect(page.getByRole("status")).toContainText("发布失败，改动还在");
	await submit(page).click();
	await expect(page.getByRole("status")).toHaveText("已发布，一分钟内生效");
	await expect(page.getByRole("button", { name: "用我的" })).toHaveCount(0);
	await expect(field(page, HELLO)).toHaveValue("Mine");
});

test("ADMIN-36 keeps what was written when the session is over", async ({ page }) => {
	const server = await serve(page);
	await openEditor(page);
	await field(page, HELLO).fill("Mine");
	server.status = 401;
	await submit(page).click();
	await expect(page.getByRole("status")).toContainText("登录过期，改动还在");
	await expect(page.getByRole("link", { name: "去新标签页登录" })).toHaveAttribute(
		"target",
		"_blank",
	);
	await expect(field(page, HELLO)).toHaveValue("Mine");
	server.status = 200;
	await submit(page).click();
	await expect(page.getByRole("status")).toHaveText("已发布，一分钟内生效");
});

test("ADMIN-36 asks before changes are left behind", async ({ page }) => {
	await serve(page);
	await openEditor(page);
	await field(page, HELLO).fill("Mine");
	const other = page
		.getByRole("button", { name: "访客", exact: true })
		.or(page.getByRole("link", { name: "访客", exact: true }));
	await other.click();
	const dialog = page.getByRole("alertdialog", { name: "还有改动没发布" });
	await dialog.getByRole("button", { name: "留下" }).click();
	await expect(dialog).toBeHidden();
	await expect(field(page, HELLO)).toHaveValue("Mine");

	// The browser asks by itself when the whole page is left.
	const asked = page.waitForEvent("dialog");
	// Playwright's own `reload` waits for a page that never comes.
	await page.evaluate(() => {
		setTimeout(() => {
			location.reload();
		}, 0);
	});
	const question = await asked;
	expect(question.type()).toBe("beforeunload");
	await question.dismiss();
	await expect(field(page, HELLO)).toHaveValue("Mine");

	await other.click();
	await dialog.getByRole("button", { name: "离开" }).click();
	await expect(page).not.toHaveURL(/content/u);
});
