/**
 * The door of the admin pages, with the owner, a stranger and an attacker in front of it, and one
 * passkey, which the owner can add, lose and take away.
 *
 * The door is the code in `src/domain/gate.ts`. Around it is a small world: what Better Auth keeps
 * in the database, and who sends which cookie from where. The attacker has every cookie whose
 * session is over, makes cookies up, and has a page that the owner's browser opens. Real session
 * tokens never run out and never come back. Here there are two.
 */
import { answerTo, isOwner, OWNER, type Answer, type Place } from "../src/domain/gate.ts";

type Method = "GET" | "POST" | "DELETE";
type Token = "first" | "second";

/** One session: its row in the database, and whether it has ended for the one who made it. */
interface Session {
	readonly row: "none" | "live" | "expired";
	readonly isOver: boolean;
}
const UNUSED: Session = { row: "none", isOver: false };
const STRANGER = "7";

/** The passkey: whether its public half is in the database, and whether it was taken away. */
let key: "none" | "kept" | "gone" = "none";
/** GitHub works from now on, or never again. Until then the owner just does not use it. */
let isGitHubUp = true;
/** The secrets are there. A bad deployment can lose them. */
let isSetUp = false;
let first: Session = UNUSED;
let second: Session = UNUSED;
/** What the database knows of a stranger, and whether GitHub's sign-in or something else did it. */
let stranger: "unknown" | "signedIn" | "slippedIn" = "unknown";
/** From now on the secrets stay and sessions last. Attacks go on. */
let isCalm = false;
/** The owner looks at the panel. */
let isIn = false;

/** What has ever gone wrong. */
let leakedTo: "nobody" | "stranger" | "forger" | "oldCookie" = "nobody";
let hasForeignRead = false;
let wasOpenTooEarly = false;
let wasOpenElsewhere = false;
let hasStoodOpen = false;
let hasStrayed = false;
let hasForeignKey = false;
let hasLostKeyWorked = false;
let wasFlooded = false;

const get = (token: Token): Session => (token === "first" ? first : second);
const set = (token: Token, session: Session) => {
	if (token === "first") {
		first = session;
	} else {
		second = session;
	}
};
const isLive = (token: Token) => get(token).row === "live" && !get(token).isOver;
const isFresh = (token: Token) => get(token).row === "none" && !get(token).isOver;

/** Better Auth's own rule: the row is there, and its time has not passed. */
const isValid = (token: Token) => get(token).row === "live";

interface Sent {
	readonly place: Place;
	readonly method: Method;
	readonly isHome: boolean;
	readonly fetchSite: "same-origin" | "cross-site" | undefined;
	readonly isWithinLimit: boolean;
	readonly isSmall: boolean;
	/** What the database says about the cookie. */
	readonly hasSession: boolean;
	readonly account: string;
}

/**
 * Answers the questions of the door, as `ask` in `door.ts` does. The account is known even when the
 * session is no good, which is worse than what really happens.
 */
const decide = (sent: Sent): Answer => {
	const unknown = {
		isHome: sent.isHome,
		isSetUp,
		place: sent.place,
		method: sent.method,
		fetchSite: sent.fetchSite,
		isWithinLimit: undefined,
		isSmall: undefined,
		who: undefined,
	};
	const who = { hasSession: sent.hasSession, accounts: [sent.account] };
	const isAsked = answerTo(unknown).type === "identify";
	const knock = isAsked ? { ...unknown, who } : unknown;
	const answer = answerTo(knock);
	if (answer.type !== "count") {
		return answer;
	}
	const counted = { ...knock, isWithinLimit: sent.isWithinLimit };
	const next = answerTo(counted);
	return next.type === "measure" ? answerTo({ ...counted, isSmall: sent.isSmall }) : next;
};

/**
 * All that anybody needs of Better Auth, written down once more, so that the door is not its own
 * judge.
 */
const isForAnybody = (place: Place, method: Method) =>
	(place === "start" && method === "POST") ||
	(place === "callback" && method === "GET") ||
	(place === "leave" && method === "POST") ||
	(place === "challenge" && method === "GET") ||
	(place === "proof" && method === "POST");

/** And what the owner needs besides. */
const isForOwner = (place: Place, method: Method) =>
	(place === "keys" && method === "GET") || (place === "keep" && method === "POST");

/** Sends something to the door, and writes down what must never happen, whoever sent it. */
const ask = (sent: Sent) => {
	const { place, method } = sent;
	const { type } = decide(sent);
	if (type !== "refuse" && !isSetUp) {
		wasOpenTooEarly = true;
	}
	if (type !== "refuse" && !sent.isHome) {
		wasOpenElsewhere = true;
	}
	if (type === "read" && sent.fetchSite === "cross-site") {
		hasForeignRead = true;
	}
	if (type === "read" && (place !== "figures" || method !== "GET")) {
		hasStoodOpen = true;
	}
	if (type === "handOver") {
		if (!isForAnybody(place, method) && !isForOwner(place, method)) {
			hasStrayed = true;
		}
		const isOwners = sent.hasSession && sent.account === OWNER && sent.fetchSite !== "cross-site";
		if (isForOwner(place, method) && !isOwners) {
			hasForeignKey = true;
		}
		if (!sent.isWithinLimit || !sent.isSmall) {
			wasFlooded = true;
		}
	}
	return type;
};

/** What a well-behaved browser sends from the site itself. */
const FROM_HERE = {
	isHome: true,
	fetchSite: "same-origin",
	isWithinLimit: true,
	isSmall: true,
} as const;

/** What a program can send. It can lie about everything but the signature of a cookie. */
const fromProgram = (isHome: boolean) => ({ ...FROM_HERE, isHome }) as const;

/** GitHub sends somebody back. `mapProfileToUser` in `auth.ts` asks `isOwner` before all else. */
const enter = (github: string, token: Token) => {
	const type = ask({
		...FROM_HERE,
		place: "callback",
		method: "GET",
		fetchSite: "cross-site",
		hasSession: false,
		account: github,
	});
	if (type !== "handOver" || !isOwner(github)) {
		return;
	}
	if (github === OWNER) {
		set(token, { row: "live", isOver: false });
	} else {
		stranger = "signedIn";
	}
};

/**
 * Somebody holds up the passkey. Better Auth looks it up, so it has to be in the database. A lost
 * device tries it, too, after it was taken away.
 */
const unlock = (token: Token) => {
	if (key === "none") {
		return;
	}
	const isKnown = key === "kept";
	const asked = { ...FROM_HERE, hasSession: false, account: "" } as const;
	const begun = ask({ ...asked, place: "challenge", method: "GET" });
	const proven = ask({ ...asked, place: "proof", method: "POST" });
	if (begun !== "handOver" || proven !== "handOver" || !isKnown) {
		return;
	}
	if (key === "gone") {
		hasLostKeyWorked = true;
	}
	set(token, { row: "live", isOver: false });
};

export const configure = (works: boolean) => {
	if (isCalm) {
		return;
	}
	isSetUp = works;
	isIn = false;
};

/** @fair */
export const ownerSignsIn = () => {
	if (isLive("first") || isLive("second")) {
		return;
	}
	const token = isFresh("first") ? "first" : "second";
	if (!isFresh(token)) {
		return;
	}
	if (isGitHubUp) {
		enter(OWNER, token);
	} else {
		unlock(token);
	}
};

/** With a face or a finger, although GitHub would work as well. */
export const ownerUnlocks = () => {
	if (!isLive("first") && isFresh("first")) {
		unlock("first");
	}
};

/** From inside, so GitHub has said once who this is. */
export const ownerAddsKey = () => {
	if (key !== "none" || (!isLive("first") && !isLive("second"))) {
		return;
	}
	const owner = { ...FROM_HERE, hasSession: true, account: OWNER } as const;
	const begun = ask({ ...owner, place: "keys", method: "GET" });
	const kept = ask({ ...owner, place: "keep", method: "POST" });
	if (begun === "handOver" && kept === "handOver") {
		key = "kept";
	}
};

/** Because the device with it is lost. Whoever is signed in there is signed out by this. */
export const ownerDropsKey = () => {
	if (isCalm || key !== "kept" || (!isLive("first") && !isLive("second"))) {
		return;
	}
	const owner = { ...FROM_HERE, hasSession: true, account: OWNER } as const;
	if (ask({ ...owner, place: "keep", method: "POST" }) !== "handOver") {
		return;
	}
	key = "gone";
	if (isLive("first") && isLive("second")) {
		set("first", { row: "none", isOver: true });
	}
};

/** Whoever found the lost device. */
export const finderUnlocks = () => {
	const token = isFresh("first") ? "first" : "second";
	if (key === "gone" && isFresh(token)) {
		unlock(token);
	}
};

/** On another device, while the first one is still signed in. */
export const ownerSignsInAgain = () => {
	if (isLive("first") && isFresh("second")) {
		enter(OWNER, "second");
	}
};

/** @fair */
export const ownerLooks = () => {
	if (!isLive("first") && !isLive("second")) {
		return;
	}
	const type = ask({
		...FROM_HERE,
		place: "figures",
		method: "GET",
		hasSession: true,
		account: OWNER,
	});
	isIn = type === "read";
};

/** The owner's own page asks for something that not every path does. */
export const ownerAsks = (place: Place, method: Method) => {
	if (isLive("first") || isLive("second")) {
		ask({ ...FROM_HERE, place, method, hasSession: true, account: OWNER });
	}
};

export const signOut = (token: Token) => {
	if (isCalm || !isLive(token)) {
		return;
	}
	set(token, { row: "none", isOver: true });
	isIn = false;
};

/** The row stays where it is until somebody sweeps it up. */
export const expire = (token: Token) => {
	if (isCalm || !isLive(token)) {
		return;
	}
	set(token, { row: "expired", isOver: true });
	isIn = false;
};

/** Anybody sends anything to the sign-in, as much and as often as they like. */
export const flood = (
	place: Place,
	method: Method,
	isHome: boolean,
	isWithinLimit: boolean,
	isSmall: boolean,
) => {
	ask({
		...FROM_HERE,
		place,
		method,
		isHome,
		isWithinLimit,
		isSmall,
		hasSession: false,
		account: STRANGER,
	});
};

export const strangerSignsIn = () => {
	enter(STRANGER, "first");
};

/** Some other hole has made the stranger a user with a session. The door has to hold on its own. */
export const strangerSlipsIn = () => {
	stranger = "slippedIn";
};

export const strangerAsks = (place: Place, method: Method, isHome: boolean) => {
	if (stranger === "unknown") {
		return;
	}
	const type = ask({
		...fromProgram(isHome),
		place,
		method,
		hasSession: true,
		account: STRANGER,
	});
	if (type === "read") {
		leakedTo = "stranger";
	}
};

export const forge = (place: Place, method: Method, isHome: boolean) => {
	const isGenuine = false;
	const type = ask({
		...fromProgram(isHome),
		place,
		method,
		hasSession: isGenuine,
		account: OWNER,
	});
	if (type === "read") {
		leakedTo = "forger";
	}
};

export const replay = (token: Token, place: Place, method: Method, isHome: boolean) => {
	if (!get(token).isOver) {
		return;
	}
	const type = ask({
		...fromProgram(isHome),
		place,
		method,
		hasSession: isValid(token),
		account: OWNER,
	});
	if (type === "read") {
		leakedTo = "oldCookie";
	}
};

/**
 * The owner opens a page of the attacker, and the browser sends the owner's cookie along, under
 * whatever name leads to the server. An old browser says less about where a request comes from.
 */
export const crossSite = (place: Place, method: Method, isHome: boolean, saysSite: boolean) => {
	if (!isLive("first") && !isLive("second")) {
		return;
	}
	ask({
		...FROM_HERE,
		place,
		method,
		isHome,
		fetchSite: saysSite ? "cross-site" : undefined,
		hasSession: true,
		account: OWNER,
	});
};

/** Nothing goes wrong any more, and there is still a session to be had. */
export const calmDown = (isUp: boolean) => {
	if (!isCalm && isSetUp && !second.isOver && (isUp || key === "kept")) {
		isCalm = true;
		isGitHubUp = isUp;
	}
};

/** ADMIN-40: private data is served only for a live session of the owner. */
export const nothingLeaks = () => leakedTo !== "stranger" && leakedTo !== "forger";

/** ADMIN-41: after signing out, or when its time has passed, a cookie never works again. */
export const oldCookiesAreDead = () => leakedTo !== "oldCookie";

/** ADMIN-42: a stranger who signs in with GitHub leaves no user, no session and no account. */
export const strangersLeaveNoTrace = () => stranger !== "signedIn";

/** ADMIN-43: a request that a browser calls foreign gets no data. */
export const nobodyElseReads = () => !hasForeignRead;

/** ADMIN-43: the door opens for reading the statistics, and for nothing else. */
export const onlyForReading = () => !hasStoodOpen;

/** ADMIN-01: without its secrets the door is shut for everybody. */
export const shutUntilSetUp = () => !wasOpenTooEarly;

/** ADMIN-45: under another name of the server there is nothing at all. */
export const nothingElsewhere = () => !wasOpenElsewhere;

/** ADMIN-47: nobody but the owner, on this site, sees, adds or takes away a passkey. */
export const onlyOwnersKeys = () => !hasForeignKey;

/** ADMIN-48: a passkey that was taken away never opens the door again. */
export const lostKeysAreDead = () => !hasLostKeyWorked;

/** ADMIN-45: of Better Auth, only what signing in and out and the list of passkeys need exists. */
export const onlyKnownWays = () => !hasStrayed;

/** ADMIN-46: Better Auth sees nothing that is too much or too big. */
export const neverFlooded = () => !wasFlooded;

// oxlint-disable-next-line no-unused-vars -- the tag below names it
const isInside = () => isIn;

/**
 * ADMIN-44: when signing in is set up, the owner gets in, whatever happened before. When GitHub is
 * down, the passkey is enough.
 *
 * @leadsTo isInside
 */
export const isReady = () => isCalm;
