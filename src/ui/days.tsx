import * as stylex from "@stylexjs/stylex";
import { motion, type MotionStyle, useReducedMotion, useScroll, useTransform } from "motion/react";
import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type CSSProperties,
} from "react";

import { textOf, useContent } from "#/client/content.ts";
import {
	latest,
	layout,
	monthsOf,
	SHOWN_DAYS,
	summarise,
	type Contributions,
	type Grain,
} from "#/domain/contributions.ts";
import { m } from "#/paraglide/messages.js";
import type { Field } from "#/scene/grains/motion.ts";
import type { GrainsRenderer } from "#/scene/grains/renderer.ts";
import { useCanvas } from "#/scene/use-canvas.ts";

import { DayNote } from "./day-note.tsx";
import { formatDay, formatMonth, formatMonthName, formatNumber } from "./format.ts";
import { color, ease } from "./tokens.stylex.ts";
import { page, type } from "./type.ts";

const TALL = "(max-aspect-ratio: 1/1)";
const isTall = () => matchMedia(TALL).matches;
const along = (day: number) =>
	({ "--at": `${((day + 0.5) / SHOWN_DAYS) * 100}%` }) as CSSProperties & MotionStyle;

/** Every grain as a dot in one path, for visitors without WebGPU and before it starts. */
const dots = (
	grains: readonly Grain[],
	place: (grain: Grain) => readonly [number, number],
): string => grains.map((grain) => `M${place(grain).join(" ")}h0`).join("");

const drawingOf = (all: Contributions) => {
	const history = latest(all);
	const grains = layout(history);
	// The second grain of a day is the first above the middle, so the line reaches half the fullest day.
	const reach = Math.floor(Math.max(0, ...history.days) / 2);
	const across = reach * 2 + 1;
	return {
		history,
		grains,
		reach,
		across,
		// Every other month is enough to find one's way, and leaves room on a phone.
		months: monthsOf(history).filter(({ date }) => Number(date.slice(5, 7)) % 2 === 1),
		wide: dots(grains, ({ day, offset }) => [day + 0.5, across / 2 - offset]),
		tall: dots(grains, ({ day, offset }) => [across / 2 + offset, day + 0.5]),
	};
};

/** A line of light for the last year, and a grain in it for each thing. It moves on every day. */
export const Days = ({ history: all }: { readonly history: Contributions }) => {
	const { history, grains, reach, across, months, wide, tall } = useMemo(
		() => drawingOf(all),
		[all],
	);
	const facts = summarise(history);
	const content = useContent();
	const section = useRef<HTMLElement>(null);
	const host = useRef<HTMLDivElement>(null);
	const box = useRef<HTMLDivElement>(null);
	const { scrollYProgress } = useScroll({ target: section, offset: ["start end", "end end"] });

	const start = useCallback(
		async (canvas: HTMLCanvasElement, onLost: () => void) => {
			const { createGrains } = await import("#/scene/grains/renderer.ts");
			const field = (width: number, height: number): Field => {
				const canvasBox = canvas.getBoundingClientRect();
				const linesBox = box.current?.getBoundingClientRect() ?? canvasBox;
				return {
					width,
					height,
					isTall: isTall(),
					days: SHOWN_DAYS,
					reach,
					box: {
						left: linesBox.left - canvasBox.left,
						top: linesBox.top - canvasBox.top,
						width: linesBox.width,
						height: linesBox.height,
					},
				};
			};
			return createGrains(canvas, {
				grains,
				field,
				order: () => scrollYProgress.get() * 1.15,
				onLost,
			});
		},
		[grains, reach, scrollYProgress],
	);
	// The names of the months wait until the grains have found them.
	const settled = useTransform(scrollYProgress, [0.5, 0.7], [0, 1]);
	const isCalm = useReducedMotion();
	const { isLive, isStill, renderer } = useCanvas<GrainsRenderer>(host, { start });

	const isMoving = isLive && isCalm !== true;
	const isSettled = useCallback(
		() => !isMoving || scrollYProgress.get() > 0.7,
		[isMoving, scrollYProgress],
	);

	// Without the grains there is nothing to scroll through, so the section gets shorter. Not under the
	// eyes of someone who is already reading it, though.
	const [isShort, setIsShort] = useState(false);
	// In the same step as the look at the place, so that no scrolling comes in between.
	useLayoutEffect(() => {
		const top = section.current?.getBoundingClientRect().top ?? 0;
		setIsShort(isStill && top >= innerHeight);
	}, [isStill]);

	useEffect(() => {
		const element = section.current;
		const onMove = ({ clientX, clientY }: PointerEvent) => {
			const area = host.current?.getBoundingClientRect();
			if (area) {
				renderer.current?.point({ x: clientX - area.left, y: clientY - area.top, isIn: true });
			}
		};
		const onLeave = () => {
			renderer.current?.point({ x: 0, y: 0, isIn: false });
		};
		element?.addEventListener("pointermove", onMove, { passive: true });
		element?.addEventListener("pointerleave", onLeave);
		element?.addEventListener("pointercancel", onLeave);
		return () => {
			element?.removeEventListener("pointermove", onMove);
			element?.removeEventListener("pointerleave", onLeave);
			element?.removeEventListener("pointercancel", onLeave);
		};
	}, [renderer]);

	const labels = isMoving ? { opacity: settled } : {};
	return (
		<section ref={section} id="days" {...stylex.props(styles.section, isShort && styles.short)}>
			<div {...stylex.props(styles.screen)}>
				<div ref={host} {...stylex.props(styles.host, !isLive && styles.away)} />
				<div {...stylex.props(page.column, styles.text)}>
					<h2 {...stylex.props(type.statement, styles.title)}>
						{textOf(content, "grains_title", m.grains_title, {})}
					</h2>
					{/* What the picture shows, for whoever cannot see it. */}
					<p {...stylex.props(type.hidden)}>
						{textOf(content, "grains_detail", m.grains_detail, {
							total: formatNumber(facts.total),
							date: formatDay(facts.busiest.date),
							count: facts.busiest.count,
						})}{" "}
						{textOf(content, "grains_source", m.grains_source, {
							active: facts.activeDays,
							from: formatMonth(facts.from),
							to: formatMonth(facts.to),
						})}
					</p>
				</div>
				<div {...stylex.props(styles.time)}>
					<div ref={box} {...stylex.props(styles.box)}>
						<svg
							aria-hidden="true"
							viewBox={`0 0 ${SHOWN_DAYS} ${across}`}
							preserveAspectRatio="none"
							{...stylex.props(styles.still, styles.wide, isLive && styles.away)}
						>
							<path d={wide} {...stylex.props(styles.dots)} />
						</svg>
						<svg
							aria-hidden="true"
							viewBox={`0 0 ${across} ${SHOWN_DAYS}`}
							preserveAspectRatio="none"
							{...stylex.props(styles.still, styles.tall, isLive && styles.away)}
						>
							<path d={tall} {...stylex.props(styles.dots)} />
						</svg>
						<DayNote history={history} isTall={isTall} isSettled={isSettled} />
					</div>
					<motion.div aria-hidden="true" {...stylex.props(styles.axis)} style={labels}>
						{months.map(({ date, day }) => (
							<span key={date} {...stylex.props(type.quiet, styles.month)} style={along(day)}>
								{formatMonthName(date)}
							</span>
						))}
					</motion.div>
				</div>
			</div>
		</section>
	);
};

const TALL_MEDIA = "@media (max-aspect-ratio: 1/1)";
const CALM = "@media (prefers-reduced-motion: reduce)";

const styles = stylex.create({
	// The extra height is what scrolling needs to turn the noise into lines.
	section: {
		position: "relative",
		height: { default: "190svh", [CALM]: "auto" },
		// A link leads to the finished lines, and not to the noise that they come from.
		scrollMarginTop: { default: "calc(-90svh - 4.5rem)", [CALM]: "-4.5rem" },
	},
	// Its whole screen has to fit into the window.
	short: { height: "auto", scrollMarginTop: "-4.5rem" },
	screen: {
		position: "sticky",
		top: 0,
		display: "flex",
		flexDirection: "column",
		height: "100svh",
		minHeight: "34rem",
		overflow: "clip",
	},
	host: {
		position: "absolute",
		inset: 0,
		// Loose grains keep clear of the text.
		maskImage:
			"linear-gradient(to bottom, transparent calc(clamp(3.5rem, 11svh, 7rem) + 5.5rem), #000 calc(clamp(3.5rem, 11svh, 7rem) + 9.5rem))",
		transitionProperty: "opacity",
		transitionDuration: "600ms",
		transitionTimingFunction: ease.out,
	},
	away: { opacity: 0 },
	text: {
		position: "relative",
		display: "grid",
		gridTemplateColumns: "minmax(0, 1fr)",
		gap: "1rem",
		paddingBlockStart: "clamp(3.5rem, 11svh, 7rem)",
		pointerEvents: "none",
	},
	title: { maxWidth: "15em" },
	// Time runs to the right, and down the screen where there is more room that way.
	time: {
		display: "grid",
		gridTemplateColumns: {
			default: "minmax(0, 1fr)",
			[TALL_MEDIA]: "1.75rem minmax(0, 1fr) 1.75rem",
		},
		gridTemplateRows: { default: "minmax(0, 1fr) 1.5rem", [TALL_MEDIA]: "minmax(0, 1fr)" },
		gap: "1rem",
		flexGrow: 1,
		minHeight: 0,
		width: "calc(100% - 2 * clamp(1.25rem, 4vw, 4rem))",
		maxWidth: 1280,
		marginInline: "auto",
		paddingBlock: "2.5rem 2rem",
	},
	box: {
		position: "relative",
		gridColumn: { default: 1, [TALL_MEDIA]: 2 },
		gridRow: 1,
		minWidth: 0,
		minHeight: 0,
	},
	axis: {
		position: "relative",
		gridColumn: 1,
		gridRow: { default: 2, [TALL_MEDIA]: 1 },
	},
	month: {
		position: "absolute",
		fontSize: "min(0.8125rem, 4.5vw)",
		lineHeight: 1,
		left: { default: "var(--at)", [TALL_MEDIA]: 0 },
		top: { default: 0, [TALL_MEDIA]: "var(--at)" },
		transform: { default: "translateX(-50%)", [TALL_MEDIA]: "translateY(-50%)" },
	},
	still: { position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible" },
	wide: { display: { default: "block", [TALL_MEDIA]: "none" } },
	tall: { display: { default: "none", [TALL_MEDIA]: "block" } },
	dots: {
		stroke: color.text,
		strokeWidth: 2,
		strokeLinecap: "round",
		vectorEffect: "non-scaling-stroke",
	},
});
