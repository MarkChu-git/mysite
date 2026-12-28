import { ParaglideMessage } from "@inlang/paraglide-js-react";
import * as stylex from "@stylexjs/stylex";
import { useAtom } from "@tanstack/react-store";
import {
	createContext,
	use,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
	type CSSProperties,
	type ReactNode,
} from "react";

import WakeSlider from "#/bits/WakeSlider.tsx";
import { textOf, useContent, useLinks } from "#/client/content.ts";
import { pickAtom } from "#/client/pick.ts";
import { CREST, SITE } from "#/content/site.ts";
import { drawHead, FACE, INK_COLOURS, type Coat } from "#/domain/cats.ts";
import { partsOf } from "#/domain/content.ts";
import { weeks, type Contributions, type Week } from "#/domain/contributions.ts";
import { NM_MAX, NM_MIN } from "#/domain/spectrum.ts";
import { m } from "#/paraglide/messages.js";
import { getLocale } from "#/paraglide/runtime.js";

import { Clowder } from "./clowder.tsx";
import { nameOf } from "./colour-name.ts";
import { opens } from "./controls.ts";
import { formatDay } from "./format.ts";
import { ToCats } from "./hand.ts";
import { glowOf, RAINBOW } from "./rainbow.ts";
import { color, ease } from "./tokens.stylex.ts";
import { type } from "./type.ts";

interface PartProps {
	readonly children?: ReactNode;
}

/** Joins words to what opens over them. */
const useAnchor = () => {
	const id = useId();
	const name = `--${id.replaceAll(/[^\w-]/gu, "")}`;
	return {
		anchor: { anchorName: name } as CSSProperties,
		over: { positionAnchor: name } as CSSProperties,
	};
};

/** The names of its versions, and who gave them. */
const VERSIONS: readonly (readonly [Coat, () => string])[] = [
	["ginger", m.cat_ginger],
	["tuxedo", m.cat_tuxedo],
	["calico", m.cat_calico],
	["ragdoll", m.cat_ragdoll],
	["siamese", m.cat_siamese],
];

const rgb = ([red, green, blue]: readonly [number, number, number]) =>
	`rgb(${red} ${green} ${blue})`;

/** The face of a cat in the size of a letter. Its eyes follow the pointer. */
const Head = ({ coat }: { readonly coat: Coat }) => {
	const head = useRef<SVGSVGElement>(null);
	const [eyes, setEyes] = useState<-1 | 0 | 1>(0);
	useEffect(() => {
		const look = ({ clientX }: PointerEvent) => {
			const box = head.current?.getBoundingClientRect();
			if (box) {
				const way = clientX - box.left - box.width / 2;
				setEyes(Math.abs(way) < box.width ? 0 : way < 0 ? -1 : 1);
			}
		};
		addEventListener("pointermove", look, { passive: true });
		return () => {
			removeEventListener("pointermove", look);
		};
	}, []);
	return (
		<svg
			ref={head}
			viewBox={`0 0 ${FACE.width} ${FACE.height}`}
			shapeRendering="crispEdges"
			aria-hidden="true"
			{...stylex.props(styles.glyph, styles.head)}
		>
			{drawHead(coat, eyes).map(({ x, y, ink, isDark }) => (
				<rect
					key={`${x},${y}`}
					x={x}
					y={y}
					width={1}
					height={1}
					fill={rgb(INK_COLOURS[ink])}
					opacity={isDark ? 0.75 : 1}
				/>
			))}
		</svg>
	);
};

/** What the site is called. Its versions are named after cats, as those of its model once were. */
const Mark = ({ children }: PartProps) => {
	const content = useContent();
	const { anchor, over } = useAnchor();
	const id = useId();
	const note = useRef<HTMLSpanElement>(null);
	const tell = use(ToCats);
	const [version, setVersion] = useState(0);
	const [coat, nameOfCat] = VERSIONS[version % VERSIONS.length] ?? ["ginger", m.cat_ginger];
	return (
		<>
			<button
				type="button"
				popoverTarget={id}
				popoverTargetAction="show"
				onClick={() => {
					const next = note.current?.matches(":popover-open") === true ? version + 1 : version;
					setVersion(next);
					tell?.({ type: "stroke", coat: VERSIONS[next % VERSIONS.length]?.[0] ?? "ginger" });
				}}
				{...stylex.props(styles.part, styles.words, styles.mark)}
				style={anchor}
			>
				<Head coat={coat} />
				{children}
			</button>
			<span
				ref={note}
				id={id}
				popover="auto"
				{...stylex.props(type.small, styles.over, styles.note, styles.version)}
				style={over}
			>
				<strong {...stylex.props(styles.strong)}>
					{SITE} {nameOfCat()}
				</strong>
				<span {...stylex.props(type.quiet)}>{textOf(content, "mark_note", m.mark_note, {})}</span>
			</span>
		</>
	);
};

/** The crest stands before the name of the university, as its rules ask. */
const Monash = ({ children }: PartProps) => (
	<button type="button" {...opens("student")} {...stylex.props(styles.part, styles.words)}>
		<img src={CREST} alt="" width={24} height={26} {...stylex.props(styles.glyph, styles.crest)} />
		{children}
	</button>
);

/** The way to the projects: a few cards, which spread when they are pointed at. */
const Projects = ({ children }: PartProps) => (
	<button
		type="button"
		{...opens("projects")}
		{...stylex.props(styles.part, styles.words, styles.deck)}
	>
		<svg viewBox="0 0 30 16" aria-hidden="true" {...stylex.props(styles.glyph)}>
			<rect x={1} y={1} width={16} height={14} rx={3} {...stylex.props(styles.sheet)} />
			<rect
				x={7}
				y={1}
				width={16}
				height={14}
				rx={3}
				{...stylex.props(styles.sheet, styles.middle)}
			/>
			<rect
				x={13}
				y={1}
				width={16}
				height={14}
				rx={3}
				{...stylex.props(styles.sheet, styles.front)}
			/>
		</svg>
		{children}
	</button>
);

const History = createContext<readonly Week[]>([]);

/** The last weeks as a line of bars. A mouse or a finger on them reads out one week. */
const Days = ({ children }: PartProps) => {
	const all = use(History);
	const most = Math.max(1, ...all.map(({ count }) => count));
	const { anchor, over } = useAnchor();
	const [at, setAt] = useState<number>();
	const week = at === undefined ? undefined : all[at];
	const note = useRef<HTMLSpanElement>(null);
	useEffect(() => {
		note.current?.togglePopover(week !== undefined);
	}, [week]);
	return (
		<>
			<a href="#days" {...stylex.props(styles.part, styles.words)}>
				<svg
					viewBox={`0 0 ${all.length * 3} 40`}
					preserveAspectRatio="none"
					aria-hidden="true"
					onPointerMove={({ clientX, currentTarget }) => {
						const { left, width } = currentTarget.getBoundingClientRect();
						const place = Math.floor(((clientX - left) / width) * all.length);
						setAt(Math.max(0, Math.min(all.length - 1, place)));
					}}
					onPointerLeave={() => {
						setAt(undefined);
					}}
					{...stylex.props(styles.weeks)}
					style={anchor}
				>
					{all.map(({ date, count }, index) => {
						// The root keeps one great week from hiding all the others.
						const height = 2 + Math.sqrt(count / most) * 38;
						return (
							<rect
								key={date}
								x={index * 3}
								y={40 - height}
								width={2}
								height={height}
								{...stylex.props(styles.bar, index === at && styles.lightFill)}
							/>
						);
					})}
				</svg>
				{children}
			</a>
			<span
				ref={note}
				popover="manual"
				aria-hidden="true"
				{...stylex.props(type.small, type.numbers, styles.over, styles.note)}
				style={over}
			>
				{week && m.summary_week({ count: week.count, date: formatDay(week.date) })}
			</span>
		</>
	);
};

/** A spectrum in the size of a word. What is picked here lights every drawing on the page. */
const Colour = ({ children }: PartProps) => {
	const [pick, setPick] = useAtom(pickAtom);
	useEffect(() => {
		document.documentElement.style.setProperty("--light", glowOf(pick));
	}, [pick]);
	return (
		<>
			<span {...stylex.props(styles.spectrum)} style={{ backgroundImage: RAINBOW }}>
				<WakeSlider
					value={pick}
					onChange={setPick}
					min={NM_MIN}
					max={NM_MAX}
					bars={24}
					gap={2}
					height={40}
					restHeight={14}
					fillColor="#fff"
					trackColor="#555"
					className={stylex.props(styles.bars).className ?? ""}
					ariaLabel={m.summary_colour()}
					formatValue={nameOf}
				/>
			</span>
			<a href="#light" {...stylex.props(styles.part, styles.words)}>
				{children}
			</a>
		</>
	);
};

const SAID_MS = 2400;

/** Copies the address, or writes a letter where copying is not allowed. */
const Hello = ({ children }: PartProps) => {
	const { email } = useLinks();
	const { anchor, over } = useAnchor();
	const note = useRef<HTMLSpanElement>(null);
	const [isCopied, setIsCopied] = useState(false);
	useEffect(() => {
		note.current?.togglePopover(isCopied);
		if (!isCopied) {
			return;
		}
		const timer = setTimeout(() => {
			setIsCopied(false);
		}, SAID_MS);
		// oxlint-disable-next-line consistent-return -- nothing was started above, so nothing to undo
		return () => {
			clearTimeout(timer);
		};
	}, [isCopied]);
	const tell = use(ToCats);
	const copy = async () => {
		tell?.({ type: "call" });
		try {
			await navigator.clipboard.writeText(email);
			setIsCopied(true);
		} catch {
			location.href = `mailto:${email}`;
		}
	};
	return (
		<>
			<button
				type="button"
				onClick={() => void copy()}
				{...stylex.props(styles.part, styles.words)}
				style={anchor}
			>
				{children}
			</button>
			<span role="status">
				<span
					ref={note}
					popover="manual"
					{...stylex.props(type.small, styles.over, styles.note)}
					style={over}
				>
					{isCopied && m.summary_copied({ email })}
				</span>
			</span>
		</>
	);
};

const Writing = ({ children }: PartProps) => {
	const { blog } = useLinks();
	return (
		<a href={blog} {...stylex.props(styles.part, styles.words)}>
			{children}
		</a>
	);
};

/** What each marked part of the text becomes. The names are those in `messages/`. */
const PARTS = {
	mark: Mark,
	monash: Monash,
	projects: Projects,
	days: Days,
	writing: Writing,
	colour: Colour,
	hello: Hello,
};

/** Everything about the owner in one paragraph, whose words can be played with. */
export const Summary = ({ history }: { readonly history: Contributions }) => {
	const latest = useMemo(() => weeks(history), [history]);
	const content = useContent();
	const changed = content.texts?.[getLocale()]?.summary;
	const message =
		changed === undefined
			? m.summary
			: // Paraglide draws this like one of its own.
				(Object.assign(() => changed, { parts: () => partsOf(changed) }) as typeof m.summary);
	return (
		<History value={latest}>
			<Clowder>
				<h1 {...stylex.props(type.hidden)}>{textOf(content, "page_title", m.page_title, {})}</h1>
				<div {...stylex.props(styles.text)}>
					<ParaglideMessage message={message} markup={PARTS} />
				</div>
			</Clowder>
		</History>
	);
};

const CHIP_HEIGHT = "0.82em";
const MOUSE = "@media (hover: hover) and (pointer: fine)";
const NO_ANCHORS = "@supports not (position-area: top)";
/** The words to play with light up one after another. */
const wake = stylex.keyframes({ from: { color: color.quiet } });

const styles = stylex.create({
	text: {
		maxWidth: { default: "24.5em", ":lang(zh)": "23em" },
		fontSize: "min(clamp(1.625rem, 0.9rem + 2.35vw, 3.125rem), 9vw, max(1.625rem, 5.4svh))",
		// White on black looks heavier than it is, and dense characters more so.
		fontWeight: { default: 560, ":lang(zh)": 540 },
		lineHeight: { default: 1.34, ":lang(zh)": 1.58 },
		letterSpacing: { default: "-0.035em", ":lang(zh)": "0" },
		textWrap: "pretty",
		// A mouse can select it. A finger that stays on it wants one of its words, or a cat.
		userSelect: { default: null, [MOUSE]: "text" },
		WebkitUserSelect: { default: null, [MOUSE]: "text" },
		color: {
			default: color.quiet,
			":has(:is(a, button, input):hover)": {
				default: null,
				"@media (hover: hover)": "rgb(244 244 242 / 0.5)",
			},
		},
		transitionProperty: "color",
		transitionDuration: "240ms",
		transitionTimingFunction: ease.out,
	},
	part: {
		display: "inline",
		color: color.text,
		letterSpacing: "inherit",
		textAlign: "start",
		borderRadius: 4,
		animationName: { default: wake, "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: "900ms",
		animationDelay: "calc(sibling-index() * 90ms)",
		animationFillMode: "backwards",
		animationTimingFunction: ease.out,
	},
	words: {
		textDecorationLine: "underline",
		textDecorationThickness: 1,
		textUnderlineOffset: "0.2em",
		textDecorationColor: {
			default: "rgb(244 244 242 / 0.28)",
			":hover": { default: null, "@media (hover: hover)": "var(--light)" },
			":focus-visible": "var(--light)",
		},
		transitionProperty: "text-decoration-color",
		transitionDuration: "160ms",
	},
	glyph: {
		display: "inline-block",
		height: CHIP_HEIGHT,
		width: "auto",
		marginInline: { default: "0 0.22em", ":lang(zh)": "0.14em 0.22em" },
		verticalAlign: "-0.09em",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: 1.2,
		overflow: "visible",
	},
	crest: { verticalAlign: "-0.12em" },
	head: { stroke: "none", verticalAlign: "-0.06em" },
	// The way it is written is part of the name.
	mark: { whiteSpace: "nowrap" },
	version: { display: { default: null, ":popover-open": "grid" }, paddingBlock: "0.5rem" },
	strong: { fontWeight: 650 },
	deck: { "--spread": { default: "0px", ":is(:hover, :focus-visible)": "1.5px" } },
	sheet: {
		fill: color.page,
		transform: "translateX(calc(-1 * var(--spread)))",
		transitionProperty: "transform",
		transitionDuration: "240ms",
		transitionTimingFunction: ease.out,
	},
	middle: { transform: "none" },
	front: { stroke: "var(--light)", transform: "translateX(var(--spread))" },
	lightFill: { fill: "var(--light)", stroke: "var(--light)" },
	weeks: {
		display: "inline-block",
		width: "4.2em",
		height: CHIP_HEIGHT,
		marginInlineEnd: "0.22em",
		verticalAlign: "-0.06em",
	},
	bar: { fill: "currentColor" },
	// The bars let the colours behind them through, and what is between the bars stays as dark as the page.
	spectrum: {
		display: "inline-flex",
		width: "3.6em",
		marginBlock: "-1rem",
		marginInlineEnd: "0.24em",
		verticalAlign: "middle",
		lineHeight: 1,
		mixBlendMode: "lighten",
		borderRadius: 6,
		outline: { default: "none", ":has(:focus-visible)": `2px solid ${color.text}` },
		outlineOffset: "-0.375rem",
	},
	bars: { backgroundColor: "#000", mixBlendMode: "multiply" },
	// Lies over the page, above the words it belongs to, or under them where there is no room.
	over: {
		position: "fixed",
		// Without anchors, at the bottom of the window.
		inset: { default: "auto", [NO_ANCHORS]: "auto 0 1.5rem" },
		positionArea: "top",
		justifySelf: "anchor-center",
		positionTryFallbacks: "flip-block",
		marginBlock: "0.625rem",
		marginInline: { default: "0.75rem", [NO_ANCHORS]: "auto" },
		color: color.text,
		backgroundColor: color.raised,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		opacity: { default: 0, ":popover-open": { default: 1, "@starting-style": 0 } },
		transform: {
			default: "translateY(6px) scale(0.98)",
			":popover-open": { default: "none", "@starting-style": "translateY(6px) scale(0.98)" },
		},
		transitionProperty: "opacity, transform, display, overlay",
		transitionBehavior: "allow-discrete",
		transitionDuration: "200ms",
		transitionTimingFunction: ease.out,
	},
	note: {
		paddingInline: "0.625rem",
		paddingBlock: "0.25rem",
		borderRadius: 8,
		letterSpacing: { default: "-0.01em", ":lang(zh)": 0 },
		width: "max-content",
		maxWidth: "min(24rem, 100vw - 1.5rem)",
		textWrap: "balance",
	},
});
