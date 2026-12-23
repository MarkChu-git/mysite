import { useAtomValue } from "@effect/atom-react";
import * as stylex from "@stylexjs/stylex";
import { AsyncResult } from "effect/reactivity";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { postsAtom } from "#/client/api.ts";
import { linesOf } from "#/domain/sheet.ts";
import { m } from "#/paraglide/messages.js";

import { formatDay } from "./format.ts";
import { color, ease } from "./tokens.stylex.ts";
import { page, type } from "./type.ts";

const COUNT = 3;

/**
 * Whether the posts may take up room. They come when the blog answers, and by then someone may be
 * reading what is under them. So they wait until their place is below the window.
 */
const useRoom = (hasPosts: boolean) => {
	const place = useRef<HTMLDivElement>(null);
	const [hasRoom, setHasRoom] = useState(false);
	useEffect(() => {
		const { current } = place;
		if (current === null || !hasPosts || hasRoom) {
			return;
		}
		// Everything from the bottom of the window up, so that only what is below it is outside.
		const observer = new IntersectionObserver(
			() => {
				// Looks again, and puts them there at once, so that no scrolling comes in between.
				if (current.getBoundingClientRect().top >= innerHeight) {
					flushSync(() => {
						setHasRoom(true);
					});
				}
			},
			{ rootMargin: "1000000px 0px 0px 0px" },
		);
		observer.observe(current);
		return () => {
			observer.disconnect();
		};
	}, [hasPosts, hasRoom]);
	return { place, hasRoom };
};

/** The latest posts, once there are any: sheets of paper, with light where the text is. */
export const Writing = () => {
	const latest = useAtomValue(postsAtom);
	const posts = AsyncResult.isSuccess(latest) ? latest.value.posts.slice(0, COUNT) : [];
	const { place, hasRoom } = useRoom(posts.length > 0);
	if (!hasRoom) {
		return <div ref={place} />;
	}
	return (
		<section id="writing" {...stylex.props(page.column, styles.section)}>
			<h2 {...stylex.props(type.hidden)}>{m.writing_title()}</h2>
			<ul {...stylex.props(styles.sheets)}>
				{posts.map(({ title, href, date }, index) => (
					<li key={href} {...stylex.props(styles.place, index % 2 === 1 && styles.other)}>
						<a href={href} {...stylex.props(styles.sheet)}>
							<span {...stylex.props(styles.title)}>{title}</span>
							<time dateTime={date} {...stylex.props(type.hidden)}>
								{formatDay(date)}
							</time>
							<svg
								viewBox="0 0 100 90"
								preserveAspectRatio="none"
								aria-hidden="true"
								{...stylex.props(styles.text)}
							>
								{linesOf(title).map((length, line) => {
									const d = `M0 ${5 + line * 10}H${length * 100}`;
									return (
										<path
											key={d}
											d={d}
											{...stylex.props(styles.line, styles.after(`${line * 45}ms`))}
										/>
									);
								})}
							</svg>
						</a>
					</li>
				))}
			</ul>
		</section>
	);
};

const NARROW = "@media (max-width: 40rem)";
const TOUCH = "@media (hover: none)";

const styles = stylex.create({
	section: { paddingBlock: "clamp(4rem, 14svh, 9rem)" },
	// Three sheets on a table. On a phone they lie on top of each other, with each title in sight.
	sheets: {
		// A whole sheet fits under the bar, even in a low window.
		"--sheet": { default: "min(23rem, 32.5%, 52svh)", [NARROW]: "min(19rem, 72vw, 52svh)" },
		display: "flex",
		flexDirection: { default: "row", [NARROW]: "column" },
		alignItems: "center",
		justifyContent: "center",
	},
	place: {
		width: "var(--sheet)",
		marginInlineStart: { default: "0.75%", ":first-child": 0, [NARROW]: 0 },
		marginBlockStart: {
			default: 0,
			[NARROW]: { default: "calc(var(--sheet) * -0.74)", ":first-child": 0 },
		},
		transform: "rotate(-2.4deg)",
		zIndex: { default: null, ":is(:hover, :focus-within)": 1 },
	},
	other: { transform: "translateY(1.25rem) rotate(1.8deg)" },
	sheet: {
		"--lit": { default: 0, ":is(:hover, :focus-visible)": 1, [TOUCH]: 1 },
		display: "flex",
		flexDirection: "column",
		// Under another sheet, only the first lines can be seen, so they follow the title at once.
		justifyContent: { default: "space-between", [NARROW]: "flex-start" },
		gap: "1.5rem",
		aspectRatio: "3 / 4",
		padding: "clamp(1.125rem, 2.2vw, 1.875rem)",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: "rgb(255 255 255 / 0.1)",
		borderRadius: 14,
		backgroundImage: "linear-gradient(160deg, #1a1a19, #101010)",
		boxShadow: "0 30px 60px -30px rgb(0 0 0 / 0.9)",
		transform: {
			default: "none",
			":active": "scale(0.985)",
			":is(:hover, :focus-visible)": "translateY(-1rem)",
		},
		transitionProperty: "transform",
		transitionDuration: "420ms",
		transitionTimingFunction: ease.out,
	},
	title: {
		fontSize: "clamp(1rem, 0.85rem + 0.6vw, 1.375rem)",
		fontWeight: { default: 600, ":lang(zh)": 580 },
		lineHeight: 1.25,
		letterSpacing: { default: "-0.012em", ":lang(zh)": 0 },
		textWrap: "balance",
		overflow: "hidden",
		display: "-webkit-box",
		WebkitBoxOrient: "vertical",
		WebkitLineClamp: 3,
	},
	text: { width: "100%", height: "58%", overflow: "visible" },
	// The light reads the page from the top when someone looks at it.
	line: {
		fill: "none",
		stroke: `color-mix(in srgb, var(--light) calc(var(--lit) * 100%), ${color.quiet})`,
		strokeWidth: 1.5,
		vectorEffect: "non-scaling-stroke",
		strokeLinecap: "round",
		opacity: "calc(0.45 + var(--lit) * 0.55)",
		transitionProperty: "stroke, opacity",
		transitionDuration: "320ms",
		transitionTimingFunction: ease.out,
	},
	after: (transitionDelay: string) => ({ transitionDelay }),
});
