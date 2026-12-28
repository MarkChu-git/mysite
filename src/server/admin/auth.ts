/** Signing in to the admin pages: with GitHub, and only for the owner of the site. */
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";

/** GitHub's number for the owner. It stays the same when the name changes. */
export const OWNER = "182319871";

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
					if (Number(id) !== Number(OWNER)) {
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
		onAPIError: { errorURL: "/admin" },
		advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } },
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

/** Whether a request comes from the owner. Everything private asks this first. */
export const isOwner = async (
	auth: Auth,
	database: D1Database,
	headers: Headers,
): Promise<boolean> => {
	const session = await auth.api.getSession({ headers });
	if (session === null) {
		return false;
	}
	// A session alone is not enough: its user has to be the one that GitHub knows by this number.
	const owner = await database
		.prepare("SELECT 1 FROM account WHERE userId = ? AND providerId = 'github' AND accountId = ?")
		.bind(session.user.id, OWNER)
		.first();
	return owner !== null;
};
