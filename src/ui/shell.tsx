import * as stylex from "@stylexjs/stylex";
import type { ReactNode } from "react";

import { LINKS, MAIN } from "#/content/site.ts";
import { m } from "#/paraglide/messages.js";
import { getLocale } from "#/paraglide/runtime.js";

import { quietControl } from "./controls.ts";
import { SoundToggle } from "./sound.tsx";
import { color, ease } from "./tokens.stylex.ts";
import { page, type } from "./type.ts";

interface HeaderProps {
	/** The same page in the other language. */
	readonly otherLanguage: string;
}

export const Header = ({ otherLanguage }: HeaderProps) => (
	<header {...stylex.props(page.column, styles.header)}>
		<nav aria-label={m.nav_label()} {...stylex.props(styles.group)}>
			<a href="#writing" {...stylex.props(quietControl.link)}>
				{m.nav_writing()}
			</a>
			<a href="#contact" {...stylex.props(quietControl.link)}>
				{m.nav_contact()}
			</a>
		</nav>
		<div {...stylex.props(styles.group)}>
			<SoundToggle />
			<a
				href={otherLanguage}
				hrefLang={getLocale() === "en" ? "zh" : "en"}
				lang={getLocale() === "en" ? "zh" : "en"}
				{...stylex.props(quietControl.link)}
			>
				{m.other_language()}
			</a>
		</div>
	</header>
);

export const SkipLink = (): ReactNode => (
	<a href={`#${MAIN}`} {...stylex.props(styles.skip)}>
		{m.skip_to_content()}
	</a>
);

export const Footer = () => (
	<footer id="contact" {...stylex.props(page.column, styles.footer)}>
		<h2 {...stylex.props(type.statement, styles.line, type.quiet)}>{m.contact_title()}</h2>
		<a
			href={`mailto:${LINKS.email}`}
			lang="en"
			{...stylex.props(type.statement, styles.line, styles.email)}
		>
			{/* Where it breaks if it has to. */}
			{LINKS.email.split("@")[0]}
			<wbr />@{LINKS.email.split("@")[1]}
		</a>
		<div {...stylex.props(styles.end)}>
			<ul aria-label={m.contact_links()} {...stylex.props(styles.group)}>
				{(
					[
						["GitHub", LINKS.github],
						["LinkedIn", LINKS.linkedin],
						["Blog", LINKS.blog],
						[m.source(), LINKS.source],
					] as const
				).map(([name, href]) => (
					<li key={name}>
						<a href={href} {...stylex.props(quietControl.link)}>
							{name}
						</a>
					</li>
				))}
			</ul>
		</div>
	</footer>
);

/** A phone whose owner has made text much larger: this is measured in the browser's own text size. */
const LARGE = "@media (max-width: 19rem)";

const styles = stylex.create({
	header: {
		position: "relative",
		zIndex: 2,
		display: "flex",
		justifyContent: "space-between",
		alignItems: "center",
		flexWrap: "wrap",
		columnGap: "1.5rem",
		minHeight: "4rem",
	},
	group: {
		display: "flex",
		flexWrap: "wrap",
		// Two groups have to look like two on the narrowest phone.
		columnGap: { default: "1.5rem", "@media (max-width: 23rem)": "1rem" },
	},
	skip: {
		position: "absolute",
		zIndex: 3,
		left: "1rem",
		top: { default: "-4rem", ":focus": "0.75rem" },
		paddingInline: "1rem",
		paddingBlock: "0.625rem",
		borderRadius: 999,
		color: color.page,
		backgroundColor: color.text,
	},
	footer: {
		display: "grid",
		justifyItems: "start",
		paddingBlockStart: "clamp(3rem, 9svh, 5rem)",
		paddingBlockEnd: "2rem",
	},
	// The address is the longest word on the page, kept on one line down to the narrowest phone.
	line: {
		fontSize: { default: "min(clamp(2rem, 1.2rem + 3.2vw, 4.25rem), 7.2vw)", [LARGE]: "10.5vw" },
	},
	email: {
		overflowWrap: "anywhere",
		textDecorationLine: "underline",
		textDecorationThickness: "0.04em",
		textUnderlineOffset: "0.14em",
		textDecorationColor: {
			default: "transparent",
			":hover": { default: null, "@media (hover: hover)": color.text },
			":focus-visible": color.text,
		},
		transitionProperty: "text-decoration-color",
		transitionDuration: "160ms",
		transitionTimingFunction: ease.out,
	},
	end: {
		display: "flex",
		flexWrap: "wrap",
		justifyContent: "space-between",
		alignItems: "center",
		gap: "0.5rem 2rem",
		width: "100%",
		marginBlockStart: "clamp(4rem, 12svh, 7rem)",
	},
});
