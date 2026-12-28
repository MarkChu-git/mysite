-- What the owner changed on the site, one row for each time it was published. The row with the
-- highest number is what visitors see. A row never changes, so every one of them can come back.
CREATE TABLE content (
	revision INTEGER PRIMARY KEY CHECK (revision > 0),
	-- Only what differs from the texts in the repository.
	data TEXT NOT NULL CHECK (json_valid(data)),
	at TEXT NOT NULL,
	-- The older revision that this one brought back. 0 is the text in the repository.
	restores INTEGER
) STRICT;
