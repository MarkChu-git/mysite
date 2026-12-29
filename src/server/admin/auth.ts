/**
 * Signing in to the admin pages, only for the owner of the site. GitHub says who that is. Once
 * inside, the owner can add passkeys, and from then on a face or a finger is enough.
 */
import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from "better-auth/api";

import { isOwner, type Who } from "#/domain/gate.ts";

export { OWNER } from "#/domain/gate.ts";

export interface AuthSecrets {
	readonly BETTER_AUTH_SECRET: string;
	readonly GITHUB_CLIENT_ID: string;
	readonly GITHUB_CLIENT_SECRET: string;
}

const WEEK_S = 7 * 24 * 60 * 60;

export const makeAuth = (database: D1Database, secrets: AuthSecrets, origin: string) =>
	betterAuth({
		appName: "markOS",
		baseURL: origin,
		secret: secrets.BETTER_AUTH_SECRET,
		database,
		telemetry: { enabled: false },
		socialProviders: {
			github: {
				clientId: secrets.GITHUB_CLIENT_ID,
				clientSecret: secrets.GITHUB_CLIENT_SECRET,
				// Nobody else even becomes a user.
				mapProfileToUser: ({ id }) => {
					// GitHub sends a number, although its type says that it is a string.
					if (!isOwner(Number(id).toString())) {
						throw new APIError(
							"FOUND",
							{ message: "Only for the owner" },
							{ location: "/admin?error=not_owner" },
						);
					}
					return {};
				},
			},
		},
		account: {
			accountLinking: { enabled: false },
			updateAccountOnSignIn: false,
			// Anybody can begin to sign in. What has to be remembered meanwhile stays with them, so that
			// nobody can fill the database with beginnings.
			storeStateStrategy: "cookie",
		},
		// A week is a week: a stolen cookie does not live longer by being used.
		session: { expiresIn: WEEK_S, disableSessionRefresh: true },
		plugins: [
			passkey({
				rpName: "markOS",
				rpID: new URL(origin).hostname,
				origin,
				// The key is found without a name, and only a face, a finger or the device's code unlocks it.
				authenticatorSelection: { residentKey: "required", userVerification: "required" },
			}),
		],
		hooks: {
			// A key is taken away when its device is gone, and whoever has that device may be signed in.
			after: createAuthMiddleware(async (context) => {
				if (context.path !== "/passkey/delete-passkey" || isAPIError(context.context.returned)) {
					return;
				}
				const here = await getSessionFromCtx(context);
				if (here !== null) {
					await context.context.adapter.deleteMany({
						model: "session",
						where: [
							{ field: "userId", value: here.user.id },
							{ field: "token", operator: "ne", value: here.session.token },
						],
					});
				}
			}),
		},
		onAPIError: { errorURL: "/admin" },
		// The door counts attempts by itself, so no address has to be written down.
		advanced: { ipAddress: { disableIpTracking: true } },
		databaseHooks: {
			// The site needs to know who it is, and nothing from GitHub after that.
			account: {
				create: {
					before: (account) =>
						Promise.resolve({
							data: { ...account, accessToken: null, refreshToken: null, idToken: null },
						}),
				},
			},
		},
	});

export type Auth = ReturnType<typeof makeAuth>;

/** What is known about whoever sends a request. The door in `gate.ts` makes up its mind about it. */
export const sessionOf = async (
	auth: Auth,
	database: D1Database,
	headers: Headers,
): Promise<Who> => {
	const session = await auth.api.getSession({ headers });
	if (session === null) {
		return { hasSession: false, accounts: [] };
	}
	// A session alone is not enough: the door compares GitHub's number for its user, too.
	const { results } = await database
		.prepare("SELECT accountId FROM account WHERE userId = ? AND providerId = 'github'")
		.bind(session.user.id)
		.all<{ readonly accountId: string }>();
	return { hasSession: true, accounts: results.map(({ accountId }) => accountId) };
};
