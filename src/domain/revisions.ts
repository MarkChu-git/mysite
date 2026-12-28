/**
 * Who may save, what the editor knows, and what visitors are shown, as pure functions.
 *
 * Every save is a new revision with the next number, and names the one that it began from. It is
 * kept only if that is still the latest, so nobody's work is ever covered by somebody who has not
 * seen it. `src/server/admin/content.ts` asks this question inside of one SQL statement.
 *
 * `formal/revisions.tla.ts` checks two editors, `formal/published.tla.ts` checks the visitors, and
 * `formal/proofs/revisions.dfy` proves both for any number of them. For that, LemmaScript turns
 * every function marked with `verify` into Dafny.
 */

/** Whether a save that began from one revision may become the next one. */
//@ verify
export const mayFollow = (latest: number, from: number): boolean => from === latest;

/** What one editor knows. */
export interface Draft {
	/** The revision that its owner had seen when they wrote what is in it now. */
	readonly from: number;
	readonly isSending: boolean;
	/** A later revision that says something else. Its owner has to look at it first. */
	readonly newer: number | undefined;
}

export type DraftEvent =
	/** A revision was put into the editor, in place of what was there. */
	| { readonly type: "opened"; readonly revision: number }
	| { readonly type: "sent" }
	| { readonly type: "saved"; readonly revision: number }
	/** The save was not the next one. `isSame` when the latest says just what is in the editor. */
	| { readonly type: "refused"; readonly revision: number; readonly isSame: boolean }
	/** No answer, or one that says nothing about revisions. It may still have been saved. */
	| { readonly type: "failed" }
	/** The owner has looked at the later revision, and wants to go on with their own words. */
	| { readonly type: "insisted" };

//@ verify
export const firstDraft = (revision: number): Draft => ({
	from: revision,
	isSending: false,
	newer: undefined,
});

//@ verify
export const canSave = (draft: Draft): boolean => !draft.isSending && draft.newer === undefined;

//@ verify
export const nextDraft = (draft: Draft, event: DraftEvent): Draft => {
	switch (event.type) {
		case "opened": {
			return draft.isSending ? draft : { ...draft, from: event.revision, newer: undefined };
		}
		case "sent": {
			return canSave(draft) ? { ...draft, isSending: true } : draft;
		}
		case "saved": {
			return draft.isSending ? { ...draft, from: event.revision, isSending: false } : draft;
		}
		case "refused": {
			if (!draft.isSending) {
				return draft;
			}
			// An answer that was lost on the way looks like this too, and then all is well.
			return event.isSame
				? { ...draft, from: event.revision, isSending: false }
				: { ...draft, newer: event.revision, isSending: false };
		}
		case "failed": {
			return { ...draft, isSending: false };
		}
		case "insisted": {
			return draft.newer === undefined ? draft : { ...draft, from: draft.newer, newer: undefined };
		}
	}
};

/** What a part of the server shows to its visitors. */
export interface Shown {
	readonly revision: number;
	/** When it has to look again, in milliseconds. */
	readonly until: number;
}

//@ verify
export const isFresh = (shown: Shown, now: number): boolean => now < shown.until;

/**
 * What to show once the database has answered. `asked` is when it was asked, because everything
 * that was saved later is missing from the answer. A slow answer never brings back an older
 * revision.
 */
//@ verify
export const nextShown = (shown: Shown, found: number, asked: number): Shown =>
	found < shown.revision ? shown : { revision: found, until: asked + 60_000 };
