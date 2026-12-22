import { useAtomValue } from "@effect/atom-react";
import * as stylex from "@stylexjs/stylex";
import { AsyncResult } from "effect/reactivity";

import { postsAtom } from "#/client/api.ts";
import { LINKS } from "#/content/site.ts";
import { m } from "#/paraglide/messages.js";

import { Arrow } from "./arrow.tsx";
import { formatDay } from "./format.ts";
import { color, ease } from "./tokens.stylex.ts";
import { page, type } from "./type.ts";

const COUNT = 3;
const PLACES = Array.from({ length: COUNT }, (_, index) => index);

const Posts = () => {
	const latest = useAtomValue(postsAtom);
	const posts = AsyncResult.isSuccess(latest) ? latest.value.posts.slice(0, COUNT) : [];
	if (posts.length > 0) {
		return (
			<ul {...stylex.props(styles.list)}>
				{posts.map(({ title, href, date }) => (
					<li key={href}>
						<a href={href} {...stylex.props(styles.row)}>
							<span {...stylex.props(type.lead, styles.title)}>
								{title}
								<Arrow />
							</span>
							<time dateTime={date} {...stylex.props(type.small, type.numbers, type.quiet)}>
								{formatDay(date)}
							</time>
						</a>
					</li>
				))}
			</ul>
		);
	}
	if (!AsyncResult.isInitial(latest)) {
		return <p {...stylex.props(type.lead, type.quiet, styles.away)}>{m.writing_away()}</p>;
	}
	return (
		<ul aria-busy="true" aria-label={m.writing_loading()} {...stylex.props(styles.list)}>
			{PLACES.map((place) => (
				<li key={place} aria-hidden="true" {...stylex.props(styles.row, styles.empty)} />
			))}
		</ul>
	);
};

export const Writing = () => (
	<section id="writing" {...stylex.props(page.column, styles.section)}>
		<h2 {...stylex.props(type.statement)}>{m.writing_title()}</h2>
		<div {...stylex.props(styles.posts)}>
			<Posts />
			<a href={LINKS.blog} {...stylex.props(styles.all)}>
				{m.writing_all()}
			</a>
		</div>
	</section>
);

const NARROW = "@media (max-width: 60rem)";

const styles = stylex.create({
	section: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 5fr) minmax(0, 8fr)", [NARROW]: "minmax(0, 1fr)" },
		gap: "2rem clamp(2rem, 6vw, 6rem)",
		paddingBlock: "clamp(3rem, 9svh, 5rem)",
	},
	posts: {
		display: "grid",
		gap: "0.75rem",
		alignContent: "start",
		// Beside the title, the first post begins as high as it does.
		marginBlockStart: { default: "-0.6875rem", [NARROW]: 0 },
	},
	// Room for three posts, so that nothing moves when they arrive.
	list: { minHeight: "16.5rem" },
	row: {
		display: "grid",
		gap: "0.25rem",
		alignContent: "center",
		minHeight: "5.5rem",
		paddingBlock: "0.875rem",
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: {
			default: color.line,
			":hover": { default: null, "@media (hover: hover)": color.quiet },
		},
		opacity: { default: 1, ":active": 0.7 },
		transitionProperty: "border-color",
		transitionDuration: "160ms",
		transitionTimingFunction: ease.out,
	},
	// On the line that the title stands on.
	away: { marginBlockStart: { default: "2rem", [NARROW]: 0 } },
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
		transitionProperty: "text-decoration-color",
		transitionDuration: "160ms",
		transitionTimingFunction: ease.out,
		textDecorationColor: {
			default: color.quiet,
			":hover": { default: null, "@media (hover: hover)": color.text },
			":focus-visible": color.text,
		},
	},
});
