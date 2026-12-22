/**
 * What happens between picking a wavelength and seeing it kept, as a pure state machine.
 *
 * The answer to a request can be lost after the server has kept the light, so "failed" means "not
 * known to be kept". Sending again is safe, because the server counts a visitor once a day.
 * `formal/submission.tla.ts` checks the page and the server together.
 */

export type Problem = "busy" | "failed";

export interface Submission {
	/** What the slider points at. */
	readonly pick: number;
	/** What is on its way to the server. */
	readonly sending: number | undefined;
	/** What the server has confirmed. */
	readonly kept: number | undefined;
	readonly problem: Problem | undefined;
}

export type SubmissionEvent =
	| { readonly type: "pick"; readonly nm: number }
	| { readonly type: "send" }
	| { readonly type: "kept" }
	| { readonly type: "refused"; readonly problem: Problem };

export const firstSubmission = (pick: number): Submission => ({
	pick,
	sending: undefined,
	kept: undefined,
	problem: undefined,
});

/** One request at a time, and none for light that is already kept. */
export const canSend = ({ pick, sending, kept }: Submission): boolean =>
	sending === undefined && pick !== kept;

export const nextSubmission = (state: Submission, event: SubmissionEvent): Submission => {
	switch (event.type) {
		case "pick":
			return { ...state, pick: event.nm, problem: undefined };
		case "send":
			return canSend(state) ? { ...state, sending: state.pick, problem: undefined } : state;
		case "kept":
			return state.sending === undefined
				? state
				: { ...state, sending: undefined, kept: state.sending };
		case "refused":
			return state.sending === undefined
				? state
				: { ...state, sending: undefined, problem: event.problem };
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
