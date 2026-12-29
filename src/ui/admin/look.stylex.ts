import * as stylex from "@stylexjs/stylex";

/** BoardUI's colours, for what is not one of its components. */
export const look = stylex.defineVars({
	page: "var(--color-background-full)",
	panel: "var(--color-background-secondary-default)",
	raised: "var(--color-background-primary-default)",
	hover: "rgb(255 255 255 / 0.04)",
	chosen: "rgb(255 255 255 / 0.08)",
	line: "var(--color-separator-border)",
	text: "var(--color-text-primary)",
	soft: "var(--color-neutral-300)",
	quiet: "var(--color-text-secondary)",
	accent: "var(--color-accent-500)",
	good: "var(--color-status-lime-text)",
	fair: "var(--color-status-yellow-text)",
	poor: "var(--color-status-rose-text)",
});
