/**
 * What happens between picking a wavelength and seeing it kept, as a pure state machine.
 *
 * The answer to a request can be lost after the server has kept the light, so "failed" means "not
 * known to be kept". Sending again is safe, because the server counts a visitor once a day.
 * `formal/submission.tla.ts` checks the page and the server together, and
 * `formal/proofs/submission.dfy` proves what holds for any light and any number of tries. For that,
 * LemmaScript turns every function marked with `verify` into Dafny.
 */

export type Problem = "busy" | "failed";

export interface Submission {
	/** What the slider points at. */
	readonly pick: number;
	/** What is on its way to the server. */
	readonly sending: number | undefined;
	/** What the server confirmed last. */
	readonly kept: number | undefined;
	/** A later request may have replaced `kept`: its answer never came. */
	readonly isUnsure: boolean;
	readonly problem: Problem | undefined;
}

export type SubmissionEvent =
	| { readonly type: "pick"; readonly nm: number }
	| { readonly type: "send" }
	| { readonly type: "kept" }
	| { readonly type: "refused"; readonly problem: Problem };

//@ verify
export const firstSubmission = (pick: number): Submission => ({
	pick,
	sending: undefined,
	kept: undefined,
	isUnsure: false,
	problem: undefined,
});

/** What the page may say is kept. */
//@ verify
export const surelyKept = (state: Submission): number | undefined =>
	state.isUnsure ? undefined : state.kept;

/** One request at a time, and none for light that is already kept. */
//@ verify
export const canSend = (state: Submission): boolean =>
	state.sending === undefined && state.pick !== surelyKept(state);

//@ verify
export const nextSubmission = (state: Submission, event: SubmissionEvent): Submission => {
	switch (event.type) {
		case "pick": {
			return { ...state, pick: event.nm, problem: undefined };
		}
		case "send": {
			return canSend(state) ? { ...state, sending: state.pick, problem: undefined } : state;
		}
		case "kept": {
			return state.sending === undefined
				? state
				: { ...state, sending: undefined, kept: state.sending, isUnsure: false };
		}
		case "refused": {
			return state.sending === undefined
				? state
				: {
						...state,
						sending: undefined,
						// A limit is a clear no. Anything else can happen after the light was kept.
						isUnsure: state.isUnsure || event.problem === "failed",
						problem: event.problem,
					};
		}
	}
};

export interface Counts {
	readonly total: number;
	readonly counts: readonly { readonly nm: number; readonly count: number }[];
}

/** The spectrum as if what is being sent had already arrived. */
export const withPending = (spectrum: Counts, { sending, kept }: Submission): Counts => {
	if (sending === undefined) {
		return spectrum;
	}
	const counts = new Map(spectrum.counts.map(({ nm, count }) => [nm, count]));
	const add = (nm: number, by: number) => {
		counts.set(nm, Math.max(0, (counts.get(nm) ?? 0) + by));
	};
	if (kept !== undefined) {
		add(kept, -1);
	}
	add(sending, 1);
	return {
		total: spectrum.total + (kept === undefined ? 1 : 0),
		counts: [...counts].map(([nm, count]) => ({ nm, count })).filter(({ count }) => count > 0),
	};
};
