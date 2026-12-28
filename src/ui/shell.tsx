import * as stylex from "@stylexjs/stylex";
import { Hydrate } from "@tanstack/react-start";
import { visible } from "@tanstack/react-start/hydration";
import type { ReactNode } from "react";

import { textOf, useContent, useLinks } from "#/client/content.ts";
import { MAIN } from "#/content/site.ts";
import { m } from "#/paraglide/messages.js";

import { quietControl } from "./controls.ts";
import { Portrait } from "./portrait.tsx";
import { color, ease } from "./tokens.stylex.ts";
import { page, type } from "./type.ts";

export const SkipLink = (): ReactNode => (
	<a href={`#${MAIN}`} {...stylex.props(styles.skip)}>
		{m.skip_to_content()}
	</a>
);

export const Footer = () => {
	const content = useContent();
	const links = useLinks();
	const [name, host] = links.email.split("@");
	return (
		<footer id="contact" {...stylex.props(page.column, styles.footer)}>
			<div {...stylex.props(styles.meet)}>
				<div>
					<h2 {...stylex.props(type.statement, styles.line, type.quiet)}>
						{textOf(content, "contact_title", m.contact_title, {})}
					</h2>
					<a
						href={`mailto:${links.email}`}
						lang="en"
						{...stylex.props(type.statement, styles.line, styles.email)}
					>
						{/* Where it breaks if it has to. */}
						{name}
						<wbr />@{host}
					</a>
				</div>
				<Hydrate when={visible({ rootMargin: "60%" })}>
					<Portrait />
				</Hydrate>
			</div>
			<div {...stylex.props(styles.end)}>
				<ul aria-label={m.contact_links()} {...stylex.props(styles.group)}>
					{(
						[
							["GitHub", links.github],
							["LinkedIn", links.linkedin],
							["Blog", links.blog],
						] as const
					).map(([place, href]) => (
						<li key={place}>
							<a href={href} {...stylex.props(quietControl.link)}>
								{place}
							</a>
						</li>
					))}
				</ul>
			</div>
		</footer>
	);
};

/** A phone whose owner has made text much larger: this is measured in the browser's own text size. */
const LARGE = "@media (max-width: 19rem)";

const styles = stylex.create({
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
	meet: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		justifyContent: "space-between",
		gap: "3rem",
		width: "100%",
	},
	// The address is the longest word on the page, kept on one line down to the narrowest phone.
	line: {
		fontSize: { default: "min(clamp(2rem, 1.2rem + 3.2vw, 4.25rem), 6.9vw)", [LARGE]: "10.5vw" },
	},
	email: {
		userSelect: "text",
		WebkitUserSelect: "text",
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
