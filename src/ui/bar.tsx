import * as stylex from "@stylexjs/stylex";
import { motion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";

import { LINKS, MAIN, NAME } from "#/content/site.ts";
import { m } from "#/paraglide/messages.js";
import { getLocale, localizeHref, setLocale } from "#/paraglide/runtime.js";

import { opens } from "./controls.ts";
import { toggleSound, useSound } from "./player.ts";
import { color, ease } from "./tokens.stylex.ts";
import { type } from "./type.ts";

/** The parts of the page that the bar leads to, by their ids. */
const PARTS = ["days", "light"] as const;
type Part = (typeof PARTS)[number];

const PART_NAMES: Readonly<Record<Part, () => string>> = {
	days: m.nav_days,
	light: m.nav_light,
};

/**
 * Which part is being read, and whether the first screen, which says whose page this is, has gone
 * by.
 */
const useReading = () => {
	const [part, setPart] = useState<Part>();
	const [hasMet, setHasMet] = useState(false);
	useEffect(() => {
		// Whatever crosses the middle of the window is being read.
		const parts = new IntersectionObserver(
			(entries) => {
				for (const { target, isIntersecting } of entries) {
					const id = PARTS.find((one) => one === target.id);
					setPart((now) => (isIntersecting ? id : now === id ? undefined : now));
				}
			},
			{ rootMargin: "-50% 0px -50% 0px" },
		);
		for (const id of PARTS) {
			const element = document.querySelector(`#${id}`);
			if (element) {
				parts.observe(element);
			}
		}
		// Everything from under the bar down (a part stops there when a link leads to it), so that only what is above it counts as gone by.
		const name = new IntersectionObserver(
			(entries) => {
				// A busy browser reports several at once, and only the last one is true.
				const entry = entries.at(-1);
				setHasMet(entry !== undefined && !entry.isIntersecting);
			},
			{ rootMargin: "-80px 0px 1000000px 0px" },
		);
		const first = document.querySelector("[data-first]");
		if (first) {
			name.observe(first);
		}
		return () => {
			parts.disconnect();
			name.disconnect();
		};
	}, []);
	return { part, hasMet };
};

const SoundToggle = () => {
	const isOn = useSound();
	return (
		<button
			type="button"
			aria-pressed={isOn}
			aria-label={m.sound()}
			onClick={() => void toggleSound()}
			{...stylex.props(styles.item, styles.round)}
		>
			<svg viewBox="0 0 16 16" aria-hidden="true" {...stylex.props(styles.bars)}>
				{[5, 11, 8, 4].map((height, index) => (
					<rect
						key={height}
						x={1 + index * 4}
						y={8 - height / 2}
						width={1.6}
						height={height}
						rx={0.8}
						{...stylex.props(styles.sound, isOn && styles.playing)}
						style={{ animationDelay: `${index * -230}ms` }}
					/>
				))}
			</svg>
		</button>
	);
};

interface BarProps {
	/** The same page in the other language. */
	readonly otherLanguage: string;
}

/** A strip of glass over the page. The name comes to it once the first screen has gone. */
export const Bar = ({ otherLanguage }: BarProps) => {
	const { part, hasMet } = useReading();
	const [pointed, setPointed] = useState<{ readonly id: string; readonly hadMet: boolean }>();
	// The name makes the bar longer, and then something else is under a pointer that did not move.
	const at = pointed?.hadMet === hasMet ? pointed.id : part;
	const home = localizeHref("/");
	const other = getLocale() === "en" ? "zh" : "en";
	const shortOther = other === "zh" ? "中" : "EN";

	/** What a button and a link in the bar have in common. */
	const look = (id: string, isWide: boolean) => ({
		onPointerMove: ({ pointerType }: { readonly pointerType: string }) => {
			if (pointerType === "mouse") {
				setPointed({ id, hadMet: hasMet });
			}
		},
		...stylex.props(
			styles.item,
			at === id && styles.here,
			isWide && styles.wide,
			id === "blog" && styles.blog,
		),
	});
	const inside = (id: string, name: ReactNode) => (
		<>
			{at === id && (
				<motion.span
					layoutId="here"
					layoutDependency={at}
					transition={{ type: "spring", stiffness: 420, damping: 36 }}
					{...stylex.props(styles.light)}
				/>
			)}
			<span {...stylex.props(styles.word)}>{name}</span>
		</>
	);

	return (
		<header {...stylex.props(styles.header)}>
			<div {...stylex.props(type.small, styles.bar)}>
				<a href={`#${MAIN}`} inert={!hasMet} {...stylex.props(styles.name, hasMet && styles.met)}>
					<span {...stylex.props(styles.inside)}>{NAME}&ensp;</span>
				</a>
				<nav
					aria-label={m.nav_label()}
					onPointerLeave={() => {
						setPointed(undefined);
					}}
					{...stylex.props(styles.group)}
				>
					<button type="button" {...opens("projects")} {...look("projects", false)}>
						{inside("projects", m.nav_projects())}
					</button>
					{PARTS.map((id) => (
						<a
							key={id}
							href={`${home}#${id}`}
							aria-current={id === part ? "location" : undefined}
							{...look(id, true)}
						>
							{inside(id, PART_NAMES[id]())}
						</a>
					))}
					<a href={LINKS.blog} {...look("blog", true)}>
						{inside("blog", m.nav_writing())}
					</a>
				</nav>
				<span {...stylex.props(styles.gap)} />
				<div {...stylex.props(styles.group)}>
					<SoundToggle />
					<a
						href={otherLanguage}
						hrefLang={other}
						lang={other}
						// Keeps the choice for the next visit. The link itself leads to the other page.
						onClick={() => {
							void setLocale(other, { reload: false });
						}}
						// What can be seen comes first, for those who say what they press.
						aria-label={`${shortOther} ${m.other_language()}`}
						{...stylex.props(styles.item, styles.round)}
					>
						{shortOther}
					</a>
				</div>
			</div>
		</header>
	);
};

const CALM = "@media (prefers-reduced-motion: reduce)";
const NARROW = "@container (max-width: 26rem)";
/** A phone whose owner has made text much larger: the bar measures itself in the size of the text. */
const LARGE = "@container (max-width: 16rem)";
const beat = stylex.keyframes({ "50%": { transform: "scaleY(0.35)" } });

const styles = stylex.create({
	// Takes its room at the top of the page, and then stays with the visitor.
	header: {
		position: "sticky",
		top: 0,
		zIndex: 2,
		display: "flex",
		justifyContent: "center",
		paddingBlock: "0.75rem",
		paddingInline: "0.25rem",
		containerType: "inline-size",
		pointerEvents: "none",
	},
	bar: {
		display: "flex",
		alignItems: "center",
		padding: 4,
		borderRadius: 999,
		backgroundColor: "rgb(26 26 25 / 0.62)",
		backdropFilter: "blur(20px) saturate(1.7)",
		// Light falls on the upper edge of the glass.
		boxShadow:
			"inset 0 0 0 1px rgb(244 244 242 / 0.08), inset 0 1px 0 rgb(244 244 242 / 0.14), 0 12px 40px rgb(0 0 0 / 0.45)",
		pointerEvents: "auto",
	},
	name: {
		display: "grid",
		gridTemplateColumns: "0fr",
		alignItems: "center",
		height: "2.5rem",
		borderRadius: 999,
		fontWeight: 600,
		letterSpacing: "-0.01em",
		whiteSpace: "nowrap",
		opacity: 0,
		transitionProperty: "grid-template-columns, opacity",
		transitionDuration: { default: "480ms", [CALM]: "0ms" },
		transitionTimingFunction: ease.out,
	},
	met: {
		gridTemplateColumns: { default: "1fr", "@container (max-width: 34rem)": "0fr" },
		opacity: { default: 1, "@container (max-width: 34rem)": 0 },
		visibility: { default: "visible", "@container (max-width: 34rem)": "hidden" },
	},
	inside: { overflow: "clip", minWidth: 0, textIndent: "1rem" },
	group: { display: "flex" },
	gap: {
		width: 1,
		height: "1.125rem",
		marginInline: { default: "0.375rem", [NARROW]: "0.125rem" },
		backgroundColor: color.line,
	},
	item: {
		position: "relative",
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		height: "2.5rem",
		paddingInline: { default: "0.875rem", [NARROW]: "0.625rem", [LARGE]: "0.375rem" },
		borderRadius: 999,
		color: {
			default: color.quiet,
			":hover": { default: null, "@media (hover: hover)": color.text },
			":focus-visible": color.text,
		},
		transform: { default: "none", ":active": "scale(0.96)" },
		transitionProperty: "color, transform",
		transitionDuration: "160ms",
		transitionTimingFunction: ease.out,
	},
	here: { color: color.text },
	// All of these are in the text too, so they go when there is no room. The blog is the first.
	wide: { display: { default: "inline-flex", [LARGE]: "none" } },
	blog: { display: { default: "inline-flex", "@container (max-width: 22rem)": "none" } },
	round: { width: { default: "2.5rem", [LARGE]: "1.875rem" }, paddingInline: 0 },
	light: {
		position: "absolute",
		inset: 0,
		borderRadius: 999,
		backgroundColor: "rgb(244 244 242 / 0.09)",
		// The light that the page is lit with shines from under the word.
		backgroundImage:
			"radial-gradient(60% 1.25rem at 50% 100%, color-mix(in srgb, var(--light) 42%, transparent), transparent)",
	},
	word: { position: "relative", whiteSpace: "nowrap" },
	bars: { width: "1rem", fill: "currentColor" },
	sound: { transformBox: "fill-box", transformOrigin: "center" },
	playing: {
		fill: "var(--light)",
		animationName: { default: beat, [CALM]: "none" },
		animationDuration: "920ms",
		animationTimingFunction: "ease-in-out",
		animationIterationCount: "infinite",
	},
});
