import * as stylex from "@stylexjs/stylex";

import { m } from "#/paraglide/messages.js";

import { type CardId, closes } from "./controls.ts";
import { color } from "./tokens.stylex.ts";

/** Puts a card away. */
export const Close = ({ card }: { readonly card: CardId }) => (
	<button
		type="button"
		aria-label={m.card_close()}
		{...closes(card)}
		{...stylex.props(styles.close)}
	>
		<svg viewBox="0 0 16 16" aria-hidden="true" {...stylex.props(styles.cross)}>
			<path d="M4 4l8 8M12 4l-8 8" />
		</svg>
	</button>
);

const styles = stylex.create({
	close: {
		display: "grid",
		placeItems: "center",
		width: "2.75rem",
		height: "2.75rem",
		borderRadius: 999,
		color: {
			default: color.quiet,
			":hover": { default: null, "@media (hover: hover)": color.text },
		},
		outlineOffset: -4,
		transform: { default: "none", ":active": "scale(0.94)" },
		transitionProperty: "color, transform",
		transitionDuration: "160ms",
	},
	cross: { width: "1.125rem", fill: "none", stroke: "currentColor", strokeWidth: 1.4 },
});
