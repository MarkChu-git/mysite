/**
 * One visitor's page and the server, with a network that loses requests and answers.
 *
 * The page runs the code in `src/domain/submission.ts`. The server keeps one wavelength per
 * visitor. A page that gave up waiting may have a request that arrives later, even after a newer
 * one.
 */
import {
	canSend,
	firstSubmission,
	nextSubmission,
	surelyKept,
	type Submission,
} from "../src/domain/submission.ts";

type Nm = 500 | 510;

let page: Submission = firstSubmission(500);
/** The request on its way, and the answer on its way back. */
let request: Nm | undefined = undefined;
let answer: Nm | undefined = undefined;
/** A request that the page no longer waits for. */
let late: Nm | undefined = undefined;
let wasLate = false;
/** What the server keeps for this visitor today, everything it ever kept, and how often it counted. */
let stored: Nm | undefined = undefined;
let ever: readonly Nm[] = [];
let total: 0 | 1 | 2 = 0;
let picks: 0 | 1 | 2 = 0;

const store = (nm: Nm) => {
	if (stored === undefined) {
		total = total === 0 ? 1 : 2;
	}
	stored = nm;
	if (!ever.includes(nm)) {
		ever = [...ever, nm];
	}
};

export const pick = (nm: Nm) => {
	if (picks === 2 || page.pick === nm) {
		return;
	}
	picks = picks === 0 ? 1 : 2;
	page = nextSubmission(page, { type: "pick", nm });
};

/**
 * The visitor presses the button, and presses again when the page says that it failed.
 *
 * @fair
 */
export const send = () => {
	if (!canSend(page)) {
		return;
	}
	page = nextSubmission(page, { type: "send" });
	request = page.sending as Nm;
};

/** @strongFair */
export const arrive = () => {
	if (request === undefined) {
		return;
	}
	store(request);
	answer = request;
	request = undefined;
};

/** @strongFair */
export const answered = () => {
	if (answer === undefined) {
		return;
	}
	answer = undefined;
	page = nextSubmission(page, { type: "kept" });
};

/** The server says no before it stores anything. */
export const refuse = (problem: "busy" | "failed") => {
	if (request === undefined) {
		return;
	}
	request = undefined;
	page = nextSubmission(page, { type: "refused", problem });
};

/** The request or its answer is lost, or too slow. The page cannot tell which. */
export const giveUp = () => {
	if (request === undefined && answer === undefined) {
		return;
	}
	if (request !== undefined && late === undefined) {
		late = request;
		wasLate = true;
	}
	request = undefined;
	answer = undefined;
	page = nextSubmission(page, { type: "refused", problem: "failed" });
};

export const arriveLate = () => {
	if (late === undefined) {
		return;
	}
	store(late);
	late = undefined;
};

/** LIGHT-02, LIGHT-09: however often a request is repeated, the visitor counts once. */
export const countsOnce = () => total === (stored === undefined ? 0 : 1);

/** LIGHT-07: the page never claims that light was kept when the server never kept it. */
export const neverLies = () => page.kept === undefined || ever.includes(page.kept as Nm);

/** What the page says is kept is what the server keeps. Only a late request can break this. */
export const agreesAtRest = () =>
	wasLate ||
	page.sending !== undefined ||
	surelyKept(page) === undefined ||
	surelyKept(page) === stored;

export const oneAtATime = () =>
	(page.sending === undefined) === (request === undefined && answer === undefined);

/**
 * LIGHT-09: a visitor who keeps trying gets there, as long as the network sometimes works.
 *
 * @eventuallyAlways
 */
export const getsThere = () => surelyKept(page) === page.pick;
