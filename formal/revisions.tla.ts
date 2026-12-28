/**
 * Two editors that are open at once, for example on a phone and on a laptop, and the database, with
 * a network that loses requests and answers.
 *
 * The editors run the code in `src/domain/revisions.ts`. A save that an editor gave up on may still
 * arrive later. What the owner wrote does not matter here, only which revision they had seen.
 */
import {
	canSave,
	firstDraft,
	mayFollow,
	nextDraft,
	type Draft,
	type DraftEvent,
} from "../src/domain/revisions.ts";

type Editor = "phone" | "laptop";

/** A save, with the revision that the owner had really seen when they pressed the button. */
interface Save {
	readonly from: number;
	readonly seen: number;
}
interface One {
	readonly draft: Draft;
	readonly seen: number;
	readonly request: Save | undefined;
	/** The number that the save got, or 0 when it was not the next one. */
	readonly answer: number | undefined;
	/** A save that the editor no longer waits for. */
	readonly late: Save | undefined;
}
const OPENED: One = {
	draft: firstDraft(0),
	seen: 0,
	request: undefined,
	answer: undefined,
	late: undefined,
};

/** For each revision, the one that its owner had seen before. Number 0 is the repository. */
let log: readonly number[] = [];
let phone: One = OPENED;
let laptop: One = OPENED;
let sent: 0 | 1 | 2 | 3 = 0;

const get = (editor: Editor): One => (editor === "phone" ? phone : laptop);
const set = (editor: Editor, one: One) => {
	if (editor === "phone") {
		phone = one;
	} else {
		laptop = one;
	}
};
const tell = (editor: Editor, event: DraftEvent, seen: number) => {
	const one = get(editor);
	set(editor, { ...one, draft: nextDraft(one.draft, event), answer: undefined, seen });
};

/** Takes a save if it is the next one. One SQL statement looks and writes, so nothing gets between. */
const take = ({ from, seen }: Save): number => {
	if (!mayFollow(log.length, from)) {
		return 0;
	}
	log = [...log, seen];
	return log.length;
};

export const send = (editor: Editor) => {
	const one = get(editor);
	if (sent === 3 || !canSave(one.draft)) {
		return;
	}
	sent = sent === 0 ? 1 : sent === 1 ? 2 : 3;
	set(editor, {
		...one,
		draft: nextDraft(one.draft, { type: "sent" }),
		request: { from: one.draft.from, seen: one.seen },
	});
};

/** @strongFair */
export const arrive = (editor: Editor) => {
	const one = get(editor);
	if (one.request === undefined) {
		return;
	}
	const answer = take(one.request);
	set(editor, { ...one, request: undefined, answer });
};

/**
 * After a no, the editor asks for the latest revision, which may be a still later one by then. It
 * may say just what is in the editor, and then the owner has nothing to look at.
 *
 * @strongFair
 */
export const answered = (editor: Editor, isSame: boolean) => {
	const { answer, seen } = get(editor);
	if (answer === undefined) {
		return;
	}
	if (answer > 0) {
		tell(editor, { type: "saved", revision: answer }, answer);
		return;
	}
	const revision = log.length;
	tell(editor, { type: "refused", revision, isSame }, isSame ? revision : seen);
};

/** The request or its answer is lost, or too slow. The editor cannot tell which. */
export const giveUp = (editor: Editor) => {
	const one = get(editor);
	if (one.request === undefined && one.answer === undefined) {
		return;
	}
	set(editor, {
		...one,
		draft: nextDraft(one.draft, { type: "failed" }),
		request: undefined,
		answer: undefined,
		late: one.request ?? one.late,
	});
};

export const arriveLate = (editor: Editor) => {
	const one = get(editor);
	if (one.late === undefined) {
		return;
	}
	take(one.late);
	set(editor, { ...one, late: undefined });
};

/** The owner looks at the later revision, and goes on with their own words. */
export const insist = (editor: Editor) => {
	const { newer } = get(editor).draft;
	if (newer !== undefined) {
		tell(editor, { type: "insisted" }, newer);
	}
};

/** The owner takes the latest revision, and gives up their own words. */
export const reopen = (editor: Editor) => {
	if (!get(editor).draft.isSending) {
		tell(editor, { type: "opened", revision: log.length }, log.length);
	}
};

/** ADMIN-33: whoever writes a revision has seen the one that it covers. */
export const nothingIsLost = () => log.every((seen, index) => seen === index);

/** An editor never thinks that it began from something that its owner has not seen. */
export const knowsWhatItSaw = () =>
	phone.draft.from === phone.seen && laptop.draft.from === laptop.seen;

const isWaiting = ({ request, answer }: One) => request !== undefined || answer !== undefined;
export const oneAtATime = () =>
	phone.draft.isSending === isWaiting(phone) && laptop.draft.isSending === isWaiting(laptop);

/**
 * No editor waits for good.
 *
 * @eventuallyAlways
 */
export const isReady = () => !phone.draft.isSending && !laptop.draft.isSending;
