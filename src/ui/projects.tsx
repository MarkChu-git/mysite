import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef } from "react";

import SpotlightCard from "#/bits/SpotlightCard.tsx";
import { textOf, useContent } from "#/client/content.ts";
import { m } from "#/paraglide/messages.js";
import { getLocale } from "#/paraglide/runtime.js";

import { Arrow } from "./arrow.tsx";
import { Close } from "./close.tsx";
import { closesBeside } from "./controls.ts";
import { projectsWith } from "./descriptions.ts";
import { Figure } from "./figures.tsx";
import { color, ease } from "./tokens.stylex.ts";
import { type } from "./type.ts";

/** All projects on one card, each as a drawing. It lies over the page once someone asks for it. */
export const Projects = () => {
	const card = useRef<HTMLDialogElement>(null);
	const content = useContent();
	// The dialog itself is only what is beside the card.
	useEffect(
		() =>
			card.current
				? closesBeside(card.current, ({ target }) => target === card.current)
				: undefined,
		[],
	);
	return (
		<dialog
			ref={card}
			id="projects"
			closedby="any"
			aria-labelledby="projects-title"
			{...stylex.props(styles.dialog)}
		>
			<SpotlightCard
				spotlightColor="var(--light)"
				intensity={0.06}
				borderGlow={0.6}
				spotlightSize={480}
				style={{ padding: 0, borderRadius: 28 }}
			>
				<div {...stylex.props(styles.content)}>
					<header {...stylex.props(styles.head)}>
						<h2 id="projects-title" {...stylex.props(styles.title)}>
							{textOf(content, "projects_title", m.projects_title, {})}
						</h2>
						<Close card="projects" />
					</header>
					<ul {...stylex.props(styles.list)}>
						{projectsWith(content).map(({ id, name, href, about }) => (
							<li key={id}>
								<a href={href} {...stylex.props(styles.project)}>
									<span {...stylex.props(styles.figure)}>
										<Figure id={id} />
									</span>
									<span {...stylex.props(styles.about)}>{about[getLocale()]}</span>
									<span {...stylex.props(type.small, type.quiet)}>
										{name}
										<Arrow />
									</span>
								</a>
							</li>
						))}
					</ul>
				</div>
			</SpotlightCard>
		</dialog>
	);
};

const NARROW = "@media (max-width: 40rem)";
/** Text made much larger on a phone. */
const LARGE = "@media (max-width: 16rem)";
const TOUCH = "@media (hover: none)";
const CALM = "@media (prefers-reduced-motion: reduce)";

/** Safari only knows `:open` since 26.5, and without it the card would be there but not be seen. */
const OPEN = ":is([open])";

const styles = stylex.create({
	dialog: {
		width: "min(66rem, 100vw - 1.5rem)",
		maxWidth: "none",
		maxHeight: "none",
		margin: "auto",
		padding: 0,
		borderWidth: 0,
		color: color.text,
		backgroundColor: "transparent",
		opacity: { default: 0, [OPEN]: { default: 1, "@starting-style": 0 } },
		transform: {
			default: "translateY(1.5rem) scale(0.96)",
			[OPEN]: { default: "none", "@starting-style": "translateY(1.5rem) scale(0.96)" },
			[CALM]: "none",
		},
		transitionProperty: "opacity, transform, display, overlay",
		transitionBehavior: "allow-discrete",
		transitionDuration: { default: "200ms", [OPEN]: "420ms" },
		transitionTimingFunction: ease.out,
		"::backdrop": {
			backgroundColor: "rgb(8 8 8 / 0.62)",
			backdropFilter: "blur(18px)",
		},
	},
	// Only the card itself moves when it is taller than the window.
	content: {
		maxHeight: "calc(100dvh - 1.5rem)",
		overflowY: "auto",
		overscrollBehavior: "contain",
		scrollbarWidth: "none",
		padding: "clamp(0.75rem, 1.6vw, 1.25rem)",
	},
	head: {
		display: "flex",
		alignItems: "center",
		justifyContent: "space-between",
		paddingInlineStart: "clamp(0.75rem, 1.4vw, 1.25rem)",
	},
	title: { fontWeight: { default: 640, ":lang(zh)": 640 }, letterSpacing: "-0.01em" },
	list: {
		display: "grid",
		gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", [LARGE]: "minmax(0, 1fr)" },
	},
	// The drawing moves while someone looks at it, or always where that cannot be known.
	project: {
		"--play": {
			default: "paused",
			":is(:hover, :focus-visible)": "running",
			[TOUCH]: "running",
		},
		display: "flex",
		flexDirection: "column",
		height: "100%",
		padding: "clamp(0.75rem, 1.4vw, 1.25rem)",
		borderRadius: 18,
		outlineOffset: -2,
		backgroundColor: {
			default: "transparent",
			":hover": { default: null, "@media (hover: hover)": "rgb(244 244 242 / 0.035)" },
		},
		transitionProperty: "background-color",
		transitionDuration: "240ms",
	},
	figure: {
		display: "block",
		// Two rows fit into a common window.
		height: { default: "clamp(8rem, 26dvh, 17rem)", [NARROW]: "clamp(6rem, 30vw, 12rem)" },
		marginBlockEnd: "clamp(0.75rem, 1.6vw, 1.25rem)",
	},
	about: {
		fontSize: { default: "1rem", [NARROW]: "0.9375rem" },
		lineHeight: 1.4,
		fontWeight: { default: 600, ":lang(zh)": 580 },
		textWrap: "pretty",
	},
});
