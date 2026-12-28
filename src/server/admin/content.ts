/** Saving what the owner changed, and bringing back what was there before. */
import { merge, problemsIn, isEdits } from "#/domain/content-rules.ts";
import type { Desk, Edits, Revision } from "#/domain/content.ts";
import { placeOf } from "#/domain/gate.ts";

import { BASE, editsIn, isGood } from "../content.ts";

export interface Answer {
	readonly status: number;
	readonly body: unknown;
}

const PATH = "/api/admin/content";
const RESTORE = `${PATH}/restore`;
/** More than all the texts at their longest. */
const MOST_BYTES = 64 * 1024;
const MOST_HISTORY = 30;

/** The same paths that the door calls `content`. */
export const isContent = (pathname: string): boolean => placeOf(pathname) === "content";

const no = (status: number, title: string, more: object = {}): Answer => ({
	status,
	body: { title, ...more },
});

/** Reads no further than it has to. What a request says about its own length may be wrong. */
const textOf = async ({ body }: Request): Promise<string | undefined> => {
	const decoder = new TextDecoder();
	let text = "";
	let size = 0;
	for await (const chunk of (body ?? []) as AsyncIterable<Uint8Array>) {
		size += chunk.byteLength;
		if (size > MOST_BYTES) {
			return undefined;
		}
		text += decoder.decode(chunk, { stream: true });
	}
	return text + decoder.decode();
};

interface Row {
	readonly revision: number;
	readonly data: string;
	readonly at: string;
	readonly restores: number | null;
}

const deskFrom = async (db: D1Database): Promise<Desk> => {
	const { results } = await db
		.prepare("SELECT revision, data, at, restores FROM content ORDER BY revision DESC LIMIT ?")
		.bind(MOST_HISTORY)
		.all<Row>();
	const history = results.map(({ revision, data, at, restores }): Revision => ({
		revision,
		at,
		restores,
		edits: editsIn(data) ?? null,
	}));
	const edits = history[0] ? history[0].edits : {};
	return {
		revision: history[0]?.revision ?? 0,
		edits: edits ?? {},
		isShown: isGood(edits ?? undefined),
		base: BASE,
		history,
	};
};

/**
 * Writes the next revision, if the one that it began from is still the latest. SQLite looks and
 * writes in one statement, and D1 runs one at a time, so of two saves only one can be the next.
 * This is `mayFollow` in `src/domain/revisions.ts`.
 */
export const append = async (
	db: D1Database,
	from: number,
	edits: Edits,
	restores: number | null = null,
): Promise<boolean> => {
	const { meta } = await db
		.prepare(
			"INSERT INTO content (revision, data, at, restores) SELECT ?1 + 1, ?2, ?3, ?4 WHERE ?1 = (SELECT coalesce(max(revision), 0) FROM content)",
		)
		.bind(from, JSON.stringify(edits), new Date().toISOString(), restores)
		.run();
	return meta.changes === 1;
};

const save = async (
	db: D1Database,
	from: number,
	edits: Edits,
	restores: number | null,
): Promise<Answer> => {
	const problems = problemsIn(merge(BASE, edits), BASE);
	if (problems.length > 0) {
		return no(422, "Does not fit the site", { problems });
	}
	return (await append(db, from, edits, restores))
		? { status: 200, body: await deskFrom(db) }
		: no(409, "Somebody was faster");
};

const editsOfRevision = async (db: D1Database, revision: number): Promise<Edits | undefined> => {
	if (revision === 0) {
		return {};
	}
	const row = await db
		.prepare("SELECT data FROM content WHERE revision = ?")
		.bind(revision)
		.first<Pick<Row, "data">>();
	return row ? editsIn(row.data) : undefined;
};

const isRevision = (value: unknown): value is number =>
	Number.isSafeInteger(value) && Number(value) >= 0;

/** What the editor says. All of it could also come from somewhere else. */
interface Sent {
	readonly from?: unknown;
	readonly edits?: unknown;
	readonly revision?: unknown;
}

const objectIn = (text: string): Sent | null => {
	try {
		return JSON.parse(text) as Sent | null;
	} catch {
		return null;
	}
};

const write = async (request: Request, db: D1Database, pathname: string): Promise<Answer> => {
	const text = await textOf(request);
	if (text === undefined) {
		return no(413, "Too much");
	}
	const sent = objectIn(text);
	const from = sent?.from;
	if (!isRevision(from)) {
		return no(400, "Bad request");
	}
	if (pathname === PATH) {
		const edits = sent?.edits;
		return isEdits(edits) ? save(db, from, edits, null) : no(400, "Bad request");
	}
	const revision = sent?.revision;
	if (!isRevision(revision)) {
		return no(400, "Bad request");
	}
	const edits = await editsOfRevision(db, revision);
	return edits ? save(db, from, edits, revision) : no(404, "Not found");
};

/** Answers the owner. The door has made sure that it is them, and that they write from this site. */
export const content = async (request: Request, db: D1Database): Promise<Answer> => {
	const { pathname } = new URL(request.url);
	if (pathname !== PATH && pathname !== RESTORE) {
		return no(404, "Not found");
	}
	try {
		if (request.method === "GET" && pathname === PATH) {
			return { status: 200, body: await deskFrom(db) };
		}
		return request.method === (pathname === PATH ? "PUT" : "POST")
			? await write(request, db, pathname)
			: no(405, "Method not allowed");
	} catch (error) {
		console.error(
			JSON.stringify({ message: "The content could not be saved", error: String(error) }),
		);
		return no(502, "The database did not answer");
	}
};
