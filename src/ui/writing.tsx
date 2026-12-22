import { useAtomValue } from "@effect/atom-react";
import * as stylex from "@stylexjs/stylex";
import { AsyncResult } from "effect/reactivity";

import { postsAtom } from "#/client/api.ts";
import { LINKS } from "#/content/site.ts";
import { m } from "#/paraglide/messages.js";

import { formatDay } from "./format.ts";
import { color, ease } from "./tokens.stylex.ts";
import { page, type } from "./type.ts";

const COUNT = 3;

export const Writing = () => {
	const posts = useAtomValue(postsAtom);
	return (
		<section id="writing" {...stylex.props(page.column, styles.section)}>
			<h2 {...stylex.props(type.statement)}>{m.writing_title()}</h2>
			<div {...stylex.props(styles.posts)}>
				{AsyncResult.matchWithWaiting(posts, {
					onWaiting: () => (
						<ul aria-busy="true" aria-label={m.writing_loading()} {...stylex.props(styles.list)}>
							{Array.from({ length: COUNT }, (_, index) => (
								<li key={index} aria-hidden="true" {...stylex.props(styles.row, styles.empty)} />
							))}
						</ul>
					),
					onSuccess: ({ value }) => (
						<ul {...stylex.props(styles.list)}>
							{value.posts.slice(0, COUNT).map(({ title, href, date }) => (
								<li key={href}>
									<a href={href} {...stylex.props(styles.row)}>
										<span {...stylex.props(type.lead, styles.title)}>{title}</span>
										<time dateTime={date} {...stylex.props(type.small, type.numbers, type.quiet)}>
											{formatDay(date)}
										</time>
									</a>
								</li>
							))}
						</ul>
					),
					onError: () => <p {...stylex.props(type.lead, type.quiet)}>{m.writing_away()}</p>,
					onDefect: () => <p {...stylex.props(type.lead, type.quiet)}>{m.writing_away()}</p>,
				})}
				<a href={LINKS.blog} {...stylex.props(styles.all)}>
					{m.writing_all()}
				</a>
			</div>
		</section>
	);
};

const NARROW = "@media (max-width: 60rem)";

const styles = stylex.create({
	section: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 5fr) minmax(0, 8fr)", [NARROW]: "minmax(0, 1fr)" },
		gap: "2rem clamp(2rem, 6vw, 6rem)",
		paddingBlock: "clamp(6rem, 18svh, 11rem)",
	},
	posts: { display: "grid", gap: "0.75rem", alignContent: "start" },
	// Room for three posts, so that nothing moves when they arrive.
	list: { minHeight: "13.5rem" },
	row: {
		display: "grid",
		gap: "0.25rem",
		alignContent: "center",
		minHeight: "4.5rem",
		paddingBlock: "0.875rem",
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: { default: color.line, ":hover": color.quiet },
		transitionProperty: "border-color",
		transitionDuration: "160ms",
		transitionTimingFunction: ease.out,
	},
	empty: { borderBottomColor: color.faint },
	title: { color: color.text },
	all: {
		display: "inline-flex",
		alignItems: "center",
		justifySelf: "start",
		minHeight: "2.75rem",
		textDecorationLine: "underline",
		textDecorationThickness: 1,
		textUnderlineOffset: "0.3em",
		textDecorationColor: { default: color.quiet, ":hover": color.text },
	},
});
