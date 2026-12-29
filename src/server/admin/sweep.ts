/**
 * Takes away what is over. Anybody can ask for a challenge to sign in with a passkey, and each one
 * is a row for five minutes. Better Auth itself only removes those that are answered.
 */
export const sweep = async (database: D1Database, now = new Date()): Promise<void> => {
	const at = now.toISOString();
	await database.batch([
		database.prepare("DELETE FROM verification WHERE expiresAt < ?").bind(at),
		database.prepare("DELETE FROM session WHERE expiresAt < ?").bind(at),
	]);
};
