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
