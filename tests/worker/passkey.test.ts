/** Passkeys with the real Better Auth, the real database and a phone that really signs. */
import type {
	PublicKeyCredentialCreationOptionsJSON,
	PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/server";
import { env } from "cloudflare:workers";
import { beforeAll, beforeEach, describe, expect, it } from "vite-plus/test";

import { OWNER } from "#/domain/gate.ts";
import type { Passkey } from "#/domain/passkey.ts";
import worker from "#/server.ts";
import { admin, type AdminBindings } from "#/server/admin/index.ts";

import { makePhone, type Phone } from "./authenticator.ts";
import { cookieFor, limiter, migrate, rows, SECRET, settle } from "./setup.ts";

const ORIGIN = "https://markos.cat";
const READY: AdminBindings = {
	DB: env.DB,
	LIMITER: limiter(() => true),
	BETTER_AUTH_SECRET: SECRET,
	GITHUB_CLIENT_ID: "client",
	GITHUB_CLIENT_SECRET: "hidden",
};

beforeAll(migrate);

beforeEach(async () => {
	await env.DB.batch(
		["passkey", "session", "account", "user", "verification"].map((table) =>
			env.DB.prepare(`DELETE FROM ${table}`),
		),
	);
});

const send = (path: string, cookie = "", body?: object, more: Record<string, string> = {}) =>
	admin(
		new Request(`${ORIGIN}${path}`, {
			headers: { cookie, origin: ORIGIN, "content-type": "application/json", ...more },
			...(body && { method: "POST", body: JSON.stringify(body) }),
		}),
		READY,
	);
const key = (
	path: string,
	...rest: readonly [cookie?: string, body?: object, more?: Record<string, string>]
) => send(`/api/auth/passkey/${path}`, ...rest);

/** The cookies that somebody has after an answer. */
const after = (cookie: string, response: Response): string => {
	const jar = new Map<string, string>();
	const given = response.headers.getSetCookie().map((line) => line.split(";")[0] ?? "");
	for (const pair of [...cookie.split("; "), ...given]) {
		const [name = "", ...value] = pair.split("=");
		jar.set(name, value.join("="));
	}
	return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
};

const add = async (phone: Phone, cookie: string, name = "iPhone"): Promise<Response> => {
	const begun = await key("generate-register-options", cookie);
	const options = await begun.json<PublicKeyCredentialCreationOptionsJSON>();
	const response = await phone.create(options);
	return key("verify-registration", after(cookie, begun), { response, name });
};

/** Signs in with nothing but the phone, and says what came back. */
const unlock = async (phone: Phone): Promise<{ response: Response; cookie: string }> => {
	const begun = await key("generate-authenticate-options");
	const options = await begun.json<PublicKeyCredentialRequestOptionsJSON>();
	const response = await key("verify-authentication", after("", begun), {
		response: await phone.sign(options),
	});
	return { response, cookie: after("", response) };
};

const isIn = async (cookie: string) => (await send("/api/admin/me", cookie)).status === 200;

describe("passkeys", () => {
	it("ADMIN-44 ADMIN-47 the owner adds one, and it alone opens the door", async () => {
		const cookie = await cookieFor(await settle());
		const phone = await makePhone(ORIGIN);
		expect((await add(phone, cookie)).status).toBe(200);
		const list = await (await key("list-user-passkeys", cookie)).json<readonly Passkey[]>();
		expect(list).toHaveLength(1);
		expect(list[0]).toMatchObject({ name: "iPhone" });
		await env.DB.prepare("DELETE FROM session").run();
		await expect(isIn(cookie)).resolves.toBe(false);
		const { response, cookie: fresh } = await unlock(phone);
		expect(response.status).toBe(200);
		await expect(isIn(fresh)).resolves.toBe(true);
	});

	it("ADMIN-47 asks the device to find the key and to recognise its owner", async () => {
		const begun = await key("generate-register-options", await cookieFor(await settle()));
		await expect(begun.json()).resolves.toMatchObject({
			rp: { id: "markos.cat", name: "markOS" },
			authenticatorSelection: { residentKey: "required", userVerification: "required" },
		});
		const asked = await key("generate-authenticate-options");
		const options = await asked.json<PublicKeyCredentialRequestOptionsJSON>();
		expect(options).toMatchObject({ rpId: "markos.cat", userVerification: "required" });
		// Which keys there are is not for everybody.
		expect(options.allowCredentials).toBeUndefined();
	});

	it("ADMIN-47 does not take a key from a phone that recognised nobody", async () => {
		const cookie = await cookieFor(await settle());
		expect((await add(await makePhone(ORIGIN, false), cookie)).status).toBe(400);
		await expect(rows("SELECT id FROM passkey")).resolves.toStrictEqual([]);
	});

	it("ADMIN-47 does not take a key that was made for another site", async () => {
		const cookie = await cookieFor(await settle());
		expect((await add(await makePhone("https://markos.evil.test"), cookie)).status).toBe(400);
		expect((await add(await makePhone("https://blog.markos.cat"), cookie)).status).toBe(400);
		await expect(rows("SELECT id FROM passkey")).resolves.toStrictEqual([]);
	});

	it.each([
		["GET", "list-user-passkeys"],
		["GET", "generate-register-options"],
		["POST", "verify-registration"],
		["POST", "delete-passkey"],
	])("ADMIN-47 %s %s is for the owner alone, and from this site", async (method, path) => {
		const body = method === "POST" ? { id: "k" } : undefined;
		expect((await key(path, "", body)).status).toBe(401);
		const stranger = await cookieFor(await settle(60_000, "7"));
		expect((await key(path, stranger, body)).status).toBe(401);
		await env.DB.prepare("UPDATE account SET accountId = ?").bind(OWNER).run();
		const foreign = await key(path, stranger, body, { "sec-fetch-site": "same-site" });
		expect(foreign.status).toBe(403);
		await expect(rows("SELECT id FROM verification")).resolves.toStrictEqual([]);
	});

	it("ADMIN-47 a session of more than a day adds none", async () => {
		const cookie = await cookieFor(await settle());
		const before = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
		await env.DB.prepare("UPDATE session SET createdAt = ?").bind(before).run();
		expect((await key("list-user-passkeys", cookie)).status).toBe(200);
		expect((await key("generate-register-options", cookie)).status).toBe(403);
	});

	it("ADMIN-48 a lost phone is signed out, and never gets in again", async () => {
		const cookie = await cookieFor(await settle());
		const phone = await makePhone(ORIGIN);
		await add(phone, cookie);
		const { cookie: lost } = await unlock(phone);
		await expect(isIn(lost)).resolves.toBe(true);
		const [row] = await rows<{ id: string }>("SELECT id FROM passkey");
		expect((await key("delete-passkey", cookie, { id: "another" })).status).toBe(404);
		await expect(isIn(lost)).resolves.toBe(true);
		expect((await key("delete-passkey", cookie, { id: row?.id })).status).toBe(200);
		await expect(isIn(lost)).resolves.toBe(false);
		await expect(isIn(cookie)).resolves.toBe(true);
		expect((await unlock(phone)).response.status).toBe(401);
	});

	it("ADMIN-48 an answer works once", async () => {
		const phone = await makePhone(ORIGIN);
		await add(phone, await cookieFor(await settle()));
		const begun = await key("generate-authenticate-options");
		const jar = after("", begun);
		const response = await phone.sign(await begun.json());
		expect((await key("verify-authentication", jar, { response })).status).toBe(200);
		expect((await key("verify-authentication", jar, { response })).status).toBe(400);
	});

	it("ADMIN-46 what nobody answered is gone with the next sweep", async () => {
		await Promise.all(Array.from({ length: 5 }, () => key("generate-authenticate-options")));
		const count = async () => (await rows("SELECT id FROM verification")).length;
		await expect(count()).resolves.toBe(5);
		const later = new Date(Date.now() - 1000).toISOString();
		await env.DB.prepare(
			"UPDATE verification SET expiresAt = ? WHERE id IN (SELECT id FROM verification LIMIT 4)",
		)
			.bind(later)
			.run();
		const cookie = await cookieFor(await settle());
		await worker.scheduled({} as ScheduledController, { ...READY });
		await expect(count()).resolves.toBe(1);
		await expect(isIn(cookie)).resolves.toBe(true);
	});
});
