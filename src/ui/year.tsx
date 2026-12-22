import * as stylex from "@stylexjs/stylex";
import { motion, type MotionStyle, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

import { layout, monthStarts, summarise, type Grain } from "#/domain/contributions.ts";
import { m } from "#/paraglide/messages.js";
import type { Field } from "#/scene/grains/motion.ts";
import type { GrainsRenderer } from "#/scene/grains/renderer.ts";
import { useCanvas } from "#/scene/use-canvas.ts";
import data from "#data/contributions.json";

import { formatDay, formatMonth, formatMonthName, formatNumber } from "./format.ts";
import { color, ease } from "./tokens.stylex.ts";
import { page, type } from "./type.ts";

const TALL = "(max-aspect-ratio: 1/1)";
const GRAINS = layout(data.days);
const SUMMARY = summarise(data);
/** Every other month is enough to find one's way, and leaves room on a phone. */
const MONTHS = monthStarts(data).filter((_, index) => index % 2 === 0);
const along = (day: number) =>
	({ "--at": `${((day + 0.5) / data.days.length) * 100}%` }) as CSSProperties & MotionStyle;
const BUSIEST = data.days.indexOf(SUMMARY.busiest.count);
const REACH = Math.max(...GRAINS.map(({ offset }) => Math.abs(offset)));

/** Every grain as a dot in one path, for visitors without WebGPU and before it starts. */
const dots = (place: (grain: Grain) => readonly [number, number]): string =>
	GRAINS.map((grain) => `M${place(grain).join(" ")}h0`).join("");

const WIDE_PATH = dots(({ day, offset }) => [day, REACH - offset]);
const TALL_PATH = dots(({ day, offset }) => [REACH + offset, day]);
const ACROSS = REACH * 2;

export const Year = () => {
	const section = useRef<HTMLElement>(null);
	const host = useRef<HTMLDivElement>(null);
	const box = useRef<HTMLDivElement>(null);
	const { scrollYProgress } = useScroll({ target: section, offset: ["start end", "end end"] });

	const start = useCallback(
		async (canvas: HTMLCanvasElement, onLost: () => void) => {
			const { createGrains } = await import("#/scene/grains/renderer.ts");
			const field = (width: number, height: number): Field => {
				const canvasBox = canvas.getBoundingClientRect();
				const yearBox = box.current?.getBoundingClientRect() ?? canvasBox;
				return {
					width,
					height,
					isTall: matchMedia(TALL).matches,
					days: data.days.length,
					reach: REACH,
					box: {
						left: yearBox.left - canvasBox.left,
						top: yearBox.top - canvasBox.top,
						width: yearBox.width,
						height: yearBox.height,
					},
				};
			};
			return createGrains(canvas, {
				grains: GRAINS,
				field,
				order: () => scrollYProgress.get() * 1.15,
				onLost,
			});
		},
		[scrollYProgress],
	);
	// The names of the months wait until the grains have found them.
	const settled = useTransform(scrollYProgress, [0.5, 0.7], [0, 1]);
	const isCalm = useReducedMotion();
	const { isLive, isStill, renderer } = useCanvas<GrainsRenderer>(host, { start });

	// Without the grains there is nothing to scroll through, so the section gets shorter. Not under the
	// eyes of someone who is already reading it, though.
	const [isShort, setIsShort] = useState(false);
	useEffect(() => {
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

	const labels = isLive && isCalm !== true ? { opacity: settled } : {};
	return (
		<section ref={section} {...stylex.props(styles.section, isShort && styles.short)}>
			<div {...stylex.props(styles.screen)}>
				<div ref={host} {...stylex.props(styles.host, !isLive && styles.away)} />
				<div {...stylex.props(page.column, styles.text)}>
					<h2 {...stylex.props(type.statement, styles.title)}>
						{m.grains_title({ total: formatNumber(SUMMARY.total) })}
					</h2>
					<p {...stylex.props(type.lead, type.quiet)}>
						{m.grains_detail({
							date: formatDay(SUMMARY.busiest.date),
							count: SUMMARY.busiest.count,
						})}
					</p>
					<p {...stylex.props(type.small, type.quiet, styles.source)}>
						{m.grains_source({
							active: SUMMARY.activeDays,
							from: formatMonth(SUMMARY.from),
							to: formatMonth(SUMMARY.to),
						})}
					</p>
				</div>
				<div aria-hidden="true" {...stylex.props(styles.time)}>
					<div ref={box} {...stylex.props(styles.box)}>
						<svg
							viewBox={`0 0 ${data.days.length - 1} ${ACROSS}`}
							preserveAspectRatio="none"
							{...stylex.props(styles.still, styles.wide, isLive && styles.away)}
						>
							<path d={WIDE_PATH} {...stylex.props(styles.dots)} />
						</svg>
						<svg
							viewBox={`0 0 ${ACROSS} ${data.days.length - 1}`}
							preserveAspectRatio="none"
							{...stylex.props(styles.still, styles.tall, isLive && styles.away)}
						>
							<path d={TALL_PATH} {...stylex.props(styles.dots)} />
						</svg>
						<motion.span {...stylex.props(styles.most)} style={{ ...along(BUSIEST), ...labels }}>
							{SUMMARY.busiest.count}
						</motion.span>
					</div>
					<motion.div {...stylex.props(styles.axis)} style={labels}>
						{MONTHS.map(({ date, day }) => (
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

const styles = stylex.create({
	// The extra height is what scrolling needs to turn the noise into a year.
	section: {
		position: "relative",
		height: { default: "190svh", "@media (prefers-reduced-motion: reduce)": "auto" },
	},
	short: { height: "auto" },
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
			"linear-gradient(to bottom, transparent calc(clamp(3.5rem, 11svh, 7rem) + 11rem), #000 calc(clamp(3.5rem, 11svh, 7rem) + 15rem))",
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
	source: { marginBlockStart: "-0.625rem" },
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
		gridColumn: { default: "auto", [TALL_MEDIA]: 2 },
		gridRow: 1,
		minWidth: 0,
		minHeight: 0,
	},
	axis: { position: "relative", gridColumn: 1, gridRow: { default: 2, [TALL_MEDIA]: 1 } },
	// Where the brightest day ends.
	most: {
		position: "absolute",
		top: { default: "auto", [TALL_MEDIA]: "var(--at)" },
		bottom: { default: "calc(100% + 0.75rem)", [TALL_MEDIA]: "auto" },
		left: { default: "var(--at)", [TALL_MEDIA]: "calc(100% + 0.625rem)" },
		transform: { default: "translateX(-50%)", [TALL_MEDIA]: "translateY(-50%)" },
		fontSize: "min(0.8125rem, 4.5vw)",
		lineHeight: 1,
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
