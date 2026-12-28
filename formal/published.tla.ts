/**
 * What visitors are shown while the owner saves, with the code in `src/domain/revisions.ts`.
 *
 * One part of the server is enough, because the parts know nothing of each other. It asks the
 * database for several visitors at once, and the answers come in any order, late or not at all.
 */
import { isFresh, nextShown, type Shown } from "../src/domain/revisions.ts";

type Visitor = "ann" | "bo";
type Words = "repository" | "one" | "other";

interface Saved {
	readonly words: Words;
	readonly at: number;
}
interface Question {
	readonly asked: number;
	/** What the database had when it looked. The words and their number come in one row. */
	readonly found: { readonly revision: number; readonly words: Words } | undefined;
}

let now = 0;
/** Every revision, the first one first. Number 0 is the text in the repository. */
let log: readonly Saved[] = [];
let shown: Shown = { revision: 0, until: 0 };
let words: Words = "repository";
let ann: Question | undefined = undefined;
let bo: Question | undefined = undefined;
let hasGoneBack = false;

const get = (visitor: Visitor): Question | undefined => (visitor === "ann" ? ann : bo);
const set = (visitor: Visitor, question: Question | undefined) => {
	if (visitor === "ann") {
		ann = question;
	} else {
		bo = question;
	}
};
const wordsOf = (revision: number): Words =>
	revision === 0 ? "repository" : (log[revision - 1]?.words ?? "repository");

export const wait = () => {
	if (now < 60_000) {
		now += 30_000;
	}
};

export const save = () => {
	if (log.length < 2) {
		log = [...log, { words: log.length === 0 ? "one" : "other", at: now }];
	}
};

export const visit = (visitor: Visitor) => {
	if (get(visitor) === undefined && !isFresh(shown, now)) {
		set(visitor, { asked: now, found: undefined });
	}
};

export const look = (visitor: Visitor) => {
	const question = get(visitor);
	if (question !== undefined && question.found === undefined) {
		const revision = log.length;
		set(visitor, { ...question, found: { revision, words: wordsOf(revision) } });
	}
};

export const answer = (visitor: Visitor) => {
	const question = get(visitor);
	if (question?.found === undefined) {
		return;
	}
	const { asked, found } = question;
	const next = nextShown(shown, found.revision, asked);
	hasGoneBack ||= next.revision < shown.revision;
	words = next.revision === found.revision ? found.words : words;
	shown = next;
	set(visitor, undefined);
};

/** The database is away or too slow. The visitor gets what was shown before. */
export const giveUp = (visitor: Visitor) => {
	set(visitor, undefined);
};

/** ADMIN-34: visitors see one published revision, or the repository, and never a part of either. */
export const isWhole = () => shown.revision <= log.length && words === wordsOf(shown.revision);

/** ADMIN-34: what is shown without a look at the database is at most a minute old. */
export const isRecent = () =>
	!isFresh(shown, now) || log.slice(shown.revision).every(({ at }) => at > now - 60_000);

/** Nobody sees the new text and then the old one again. */
export const neverGoesBack = () => !hasGoneBack;
