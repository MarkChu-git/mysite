import * as stylex from "@stylexjs/stylex";

/** Says that a row leads somewhere else. */
export const Arrow = () => (
	<svg viewBox="0 0 10 10" aria-hidden="true" {...stylex.props(styles.arrow)}>
		<path d="M2 8 8 2M3 2h5v5" fill="none" stroke="currentColor" strokeWidth="1.3" />
	</svg>
);

const styles = stylex.create({
	arrow: { display: "inline-block", width: "0.625rem", marginInlineStart: "0.4375rem" },
});
