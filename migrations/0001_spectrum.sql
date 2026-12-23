-- The light left by all visitors, as one count per wavelength. Kept for good.
CREATE TABLE spectrum (
	nm INTEGER PRIMARY KEY CHECK (nm BETWEEN 380 AND 700),
	count INTEGER NOT NULL CHECK (count >= 0)
) STRICT;

-- Who has left light today, under a name that means nothing tomorrow. Kept for two days.
CREATE TABLE visit (
	visitor TEXT PRIMARY KEY,
	day TEXT NOT NULL,
	nm INTEGER NOT NULL CHECK (nm BETWEEN 380 AND 700)
) STRICT, WITHOUT ROWID;

CREATE INDEX visit_day ON visit (day);

-- The secret that turns an address into a visitor for one day. Kept for two days.
CREATE TABLE salt (
	day TEXT PRIMARY KEY,
	value TEXT NOT NULL
) STRICT, WITHOUT ROWID;
