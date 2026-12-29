-- The passkeys of the owner: Face ID, a fingerprint or a security key. Only the public half of each
-- is here, which opens nothing.
CREATE TABLE passkey (
	id TEXT PRIMARY KEY,
	name TEXT,
	publicKey TEXT NOT NULL,
	userId TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
	credentialID TEXT NOT NULL UNIQUE,
	counter INTEGER NOT NULL,
	deviceType TEXT NOT NULL,
	backedUp INTEGER NOT NULL,
	transports TEXT,
	createdAt TEXT,
	aaguid TEXT
) STRICT;

CREATE INDEX passkey_userId_idx ON passkey (userId);
