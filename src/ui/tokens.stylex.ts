import * as stylex from "@stylexjs/stylex";

/** Black, white, and white seen through less light. Colour comes only from the light itself. */
export const color = stylex.defineVars({
	page: "#080808",
	raised: "#131312",
	text: "#f4f4f2",
	quiet: "rgb(244 244 242 / 0.58)",
	line: "rgb(244 244 242 / 0.12)",
	faint: "rgb(244 244 242 / 0.06)",
});

export const font = stylex.defineVars({
	mono: '"Geist Mono Variable", ui-monospace, "SF Mono", Menlo, monospace',
});

export const ease = stylex.defineVars({
	out: "cubic-bezier(0.23, 1, 0.32, 1)",
});
