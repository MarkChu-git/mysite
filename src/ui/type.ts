import * as stylex from "@stylexjs/stylex";

import { color } from "./tokens.stylex.ts";

/** The few ways text is set on this site. */
export const type = stylex.create({
	statement: {
		fontSize: "clamp(2rem, 1.2rem + 3.2vw, 4.25rem)",
		fontWeight: 560,
		// Chinese characters fill their square, and need more air than Latin letters.
		lineHeight: { default: 1.06, ":lang(zh)": 1.22 },
		letterSpacing: { default: "-0.03em", ":lang(zh)": "0" },
		wordBreak: "auto-phrase",
		textWrap: "balance",
	},
	lead: {
		fontSize: "clamp(1.125rem, 1rem + 0.5vw, 1.375rem)",
		fontWeight: 480,
		lineHeight: 1.36,
		letterSpacing: { default: "-0.012em", ":lang(zh)": "0" },
		wordBreak: "auto-phrase",
		textWrap: "pretty",
	},
	small: { fontSize: "0.9375rem", lineHeight: 1.45 },
	quiet: { color: color.quiet },
	numbers: { fontVariantNumeric: "tabular-nums" },
	hidden: {
		position: "absolute",
		width: 1,
		height: 1,
		overflow: "hidden",
		clipPath: "inset(50%)",
		whiteSpace: "nowrap",
	},
});

export const page = stylex.create({
	column: {
		width: "100%",
		maxWidth: "calc(1280px + 2 * clamp(1.25rem, 4vw, 4rem))",
		marginInline: "auto",
		paddingInline: "clamp(1.25rem, 4vw, 4rem)",
	},
});
