-- Everything that GitHub said at the last visit, as JSON: the first day, the total, and one number
-- for each day since. One row, which each visit replaces. GitHub can always fill it again.
CREATE TABLE history (
	id INTEGER PRIMARY KEY CHECK (id = 1),
	data TEXT NOT NULL CHECK (json_valid(data))
) STRICT;
