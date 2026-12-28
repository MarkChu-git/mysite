import * as stylex from "@stylexjs/stylex";
import { useEffect } from "react";

import { m } from "#/paraglide/messages.js";

import { quietControl } from "./controls.ts";
import { page, type } from "./type.ts";

/** What Chromium, Firefox and Safari say when a file of the page is not there. */
const NOT_THERE = /dynamically imported module|importing a module script failed/iu;
const KEY = "reloads";
/** How often the page tries again by itself, and how long it waits before the first time. */
const TRIES = 5;
const FIRST_WAIT_MS = 1500;

/**
 * Stands in for a page that could not be drawn. While a new version of the site goes out, a page of
 * the new one may ask for its files where there is still the old one. A moment later they are
 * there, so the page tries again by itself, each time after twice as long.
 */
export const Broken = ({ error }: { readonly error: unknown }) => {
	useEffect(() => {
		if (!(error instanceof Error && NOT_THERE.test(error.message))) {
			return;
		}
		const tries = Number(sessionStorage.getItem(KEY) ?? 0);
		if (tries >= TRIES) {
			// Whoever presses the button starts anew.
			sessionStorage.removeItem(KEY);
			return;
		}
		const timer = setTimeout(
			() => {
				sessionStorage.setItem(KEY, String(tries + 1));
				location.reload();
			},
			FIRST_WAIT_MS * 2 ** tries,
		);
		return () => {
			clearTimeout(timer);
		};
	}, [error]);
	return (
		<div {...stylex.props(page.column, styles.dark)}>
			<h1 {...stylex.props(type.statement)}>{m.broken_title()}</h1>
			<button
				type="button"
				onClick={() => {
					location.reload();
				}}
				{...stylex.props(type.lead, quietControl.link, styles.again)}
			>
				{m.broken_again()}
			</button>
		</div>
	);
};

const styles = stylex.create({
	dark: { display: "grid", alignContent: "center", gap: "0.5rem", minHeight: "70svh" },
	again: { justifySelf: "start" },
});
