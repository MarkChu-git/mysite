/** Signing in with a finger that the browser makes up. The server's side is in `tests/worker`. */
import type { Page } from "@playwright/test";

import type { Passkey } from "../../src/domain/passkey.ts";
import { expect, test } from "./setup.ts";

const CHALLENGE = "AAECAwQFBgcICQoLDA0ODw";
const ASK = { challenge: CHALLENGE, rpId: "localhost", userVerification: "required" };
const CREATE = {
	challenge: CHALLENGE,
	rp: { id: "localhost", name: "markOS" },
	user: { id: "AAEC", name: "Mark", displayName: "Mark" },
	pubKeyCredParams: [{ type: "public-key", alg: -7 }],
	authenticatorSelection: { residentKey: "required", userVerification: "required" },
	excludeCredentials: [],
};
const PHONE: Passkey = { id: "p", name: "iPhone", createdAt: "2026-12-20T03:00:00.000Z" };

/** A device that knows its owner. It says yes at once, or no. */
const fingerprint = async (page: Page, isRecognised = true) => {
	const devtools = await page.context().newCDPSession(page);
	await devtools.send("WebAuthn.enable");
	const { authenticatorId } = await devtools.send("WebAuthn.addVirtualAuthenticator", {
		options: {
			protocol: "ctap2",
			transport: "internal",
			hasResidentKey: true,
			hasUserVerification: true,
			isUserVerified: isRecognised,
			automaticPresenceSimulation: true,
		},
	});
	return { devtools, authenticatorId };
};

/** A server that believes the first signature it gets, and keeps the list. */
const serve = async (page: Page, start: { isIn: boolean; keys: readonly Passkey[] }) => {
	const state = { ...start, sent: [] as { path: string; body: string }[], refuses: 0 };
	await page.route("**/api/admin/**", (route) =>
		state.isIn
			? route.fulfill({
					json: route.request().url().endsWith("/me")
						? { isOwner: true }
						: { speeds: [], workers: [], flow: [], broken: [] },
				})
			: route.fulfill({ status: 401, json: {} }),
	);
	await page.route("**/api/auth/passkey/**", (route) => {
		const path = new URL(route.request().url()).pathname.split("/").at(-1) ?? "";
		if (route.request().method() === "POST") {
			state.sent.push({ path, body: route.request().postData() ?? "" });
		}
		if (state.refuses > 0 && path !== "list-user-passkeys") {
			return route.fulfill({ status: state.refuses, json: {} });
		}
		switch (path) {
			case "generate-authenticate-options": {
				return route.fulfill({ json: ASK });
			}
			case "generate-register-options": {
				return route.fulfill({ json: CREATE });
			}
			case "verify-authentication": {
				state.isIn = true;
				break;
			}
			case "verify-registration": {
				state.keys = [...state.keys, { ...PHONE, id: "new", name: "Mac" }];
				break;
			}
			case "delete-passkey": {
				state.keys = [];
				break;
			}
			default: {
				return route.fulfill({ json: state.keys });
			}
		}
		return route.fulfill({ json: {} });
	});
	return state;
};

const enter = (page: Page) => page.getByRole("button", { name: "使用通行密钥登录" });
const list = (page: Page) => page.getByRole("dialog", { name: "通行密钥" });
const openList = async (page: Page) => {
	await page.goto("/admin?tab=health");
	await page.getByRole("button", { name: "通行密钥" }).click();
	await expect(list(page)).toBeVisible();
};

test("ADMIN-49 adds this device, and signs in with it", async ({ page }) => {
	await fingerprint(page);
	const state = await serve(page, { isIn: true, keys: [] });
	await openList(page);
	await expect(list(page).getByRole("listitem")).toHaveCount(0);
	await list(page).getByRole("button", { name: "添加此设备" }).click();
	await expect(list(page).getByRole("listitem")).toHaveText(/^Mac12\/20/u);
	expect(state.sent.map(({ path }) => path)).toStrictEqual(["verify-registration"]);
	// The door takes 4096 bytes.
	expect(state.sent[0]?.body.length).toBeLessThan(2500);

	state.isIn = false;
	await page.goto("/admin?tab=health");
	await enter(page).click();
	await expect(page.getByRole("navigation", { name: "后台" })).toBeVisible();
	expect(state.sent.at(-1)?.path).toBe("verify-authentication");
	expect(state.sent.at(-1)?.body.length).toBeLessThan(2500);
});

test("ADMIN-49 takes a device away only when asked twice", async ({ page }) => {
	const state = await serve(page, { isIn: true, keys: [PHONE] });
	await openList(page);
	await list(page).getByRole("button", { name: "移除 iPhone" }).click();
	expect(state.sent).toStrictEqual([]);
	await list(page).getByRole("button", { name: "移除并退出其他设备" }).click();
	await expect(list(page).getByRole("listitem")).toHaveCount(0);
	expect(state.sent).toStrictEqual([{ path: "delete-passkey", body: '{"id":"p"}' }]);
});

test("ADMIN-49 says what is wrong at the door", async ({ page }) => {
	const { devtools, authenticatorId } = await fingerprint(page);
	const state = await serve(page, { isIn: true, keys: [] });
	await openList(page);
	await list(page).getByRole("button", { name: "添加此设备" }).click();
	await expect(list(page).getByRole("listitem")).toHaveCount(1);
	state.isIn = false;
	await page.goto("/admin");
	const says = page.getByRole("alert");

	await devtools.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: false });
	await enter(page).click();
	await expect(says).toHaveText("验证未完成");
	await devtools.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: true });

	state.refuses = 429;
	await enter(page).click();
	await expect(says).toHaveText("登录服务不可用，请重试");
	state.refuses = 0;
	await page.route("**/verify-authentication", (route) => route.fulfill({ status: 401, json: {} }));
	await enter(page).click();
	await expect(says).toHaveText("该通行密钥已失效，请使用 GitHub 登录");
});

test("ADMIN-49 says when signing in was too long ago to add a device", async ({ page }) => {
	const state = await serve(page, { isIn: true, keys: [PHONE] });
	state.refuses = 403;
	await openList(page);
	await list(page).getByRole("button", { name: "添加此设备" }).click();
	await expect(list(page).getByRole("alert")).toHaveText("登录已超过 24 小时，请重新登录后再添加");
});

test("ADMIN-49 leaves GitHub when the browser knows no passkeys", async ({ page }) => {
	await page.addInitScript(() => {
		Reflect.deleteProperty(globalThis, "PublicKeyCredential");
	});
	await serve(page, { isIn: false, keys: [] });
	await page.goto("/admin");
	await expect(page.getByRole("button", { name: "使用 GitHub 登录" })).toBeVisible();
	await expect(enter(page)).toHaveCount(0);
});

test("ADMIN-02 the door fits, and leads back to the site", async ({ page }) => {
	await serve(page, { isIn: false, keys: [] });
	await page.goto("/admin");
	await expect(enter(page)).toBeVisible();
	await expect(page).toHaveTitle("markOS 后台");
	await expect(page.getByRole("link", { name: "Mark Chu 的个人网站" })).toHaveAttribute(
		"href",
		"/",
	);
	const height = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
	expect(height).toBeLessThanOrEqual(0);
});
