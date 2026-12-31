import * as stylex from "@stylexjs/stylex";

import { color, ease } from "./tokens.stylex.ts";

/** Things that can be pressed, and stay out of the way until they are. */
export const quietControl = stylex.create({
	link: {
		display: "inline-flex",
		alignItems: "center",
		// A target of at least 44 pixels around a small word.
		minHeight: "2.75rem",
		color: {
			default: color.quiet,
			":hover": { default: null, "@media (hover: hover)": color.text },
			":focus-visible": color.text,
		},
		opacity: { default: 1, ":active": 0.7 },
		transitionProperty: "color",
		transitionDuration: "160ms",
		transitionTimingFunction: ease.out,
	},
});

/** What lies over the page once someone asks for it. */
export type CardId = "projects" | "student";

/** For a browser that does not know commands yet. */
const byHand = (id: CardId, act: (card: HTMLDialogElement) => void) => () => {
	const card = document.querySelector(`#${id}`);
	if (!("commandForElement" in HTMLButtonElement.prototype) && card instanceof HTMLDialogElement) {
		act(card);
	}
};

/**
 * What a button needs to open a card. The browser does it, even without scripts. React passes the
 * command on, but does not know its type yet.
 */
export const opens = (id: CardId): object => ({
	"aria-haspopup": "dialog",
	command: "show-modal",
	commandfor: id,
	onClick: byHand(id, (card) => {
		card.showModal();
	}),
});

export const closes = (id: CardId): object => ({
	command: "close",
	commandfor: id,
	onClick: byHand(id, (card) => {
		card.close();
	}),
});

/**
 * Closes a card when somebody presses beside it, and returns what ends that. Safari only knows
 * `closedby` since 27.3.
 */
export const closesBeside = (
	card: HTMLDialogElement,
	isBeside: (press: PointerEvent) => boolean,
): (() => void) => {
	const listening = new AbortController();
	const { signal } = listening;
	// Where the press began is what counts: a hand may slip off the card.
	let wasBeside = false;
	card.addEventListener(
		"pointerdown",
		(event) => {
			wasBeside = isBeside(event);
		},
		{ signal },
	);
	// Not before the press is over: it would take the focus from where the card was opened.
	card.addEventListener(
		"click",
		() => {
			if (wasBeside) {
				card.close();
			}
		},
		{ signal },
	);
	return () => {
		listening.abort();
	};
};
