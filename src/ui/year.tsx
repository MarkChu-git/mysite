import * as stylex from "@stylexjs/stylex";
import { useScroll } from "motion/react";
import { useCallback, useEffect, useRef } from "react";

import data from "#data/contributions.json";
import { layout, summarise, type Grain } from "#/domain/contributions.ts";
import { m } from "#/paraglide/messages.js";
import type { Field } from "#/scene/grains/motion.ts";
import type { GrainsRenderer } from "#/scene/grains/renderer.ts";
import { useCanvas } from "#/scene/use-canvas.ts";

import { formatDay, formatMonth, formatNumber } from "./format.ts";
import { color, ease } from "./tokens.stylex.ts";
import { page, type } from "./type.ts";

const TALL = "(max-aspect-ratio: 1/1)";
const GRAINS = layout(data.days);
const SUMMARY = summarise(data);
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
			const field = (width: number, height: number): Field => ({
				width,
				height,
				isTall: matchMedia(TALL).matches,
				days: data.days.length,
				reach: REACH,
				box: {
					left: box.current?.offsetLeft ?? 0,
					top: box.current?.offsetTop ?? 0,
					width: box.current?.offsetWidth ?? width,
					height: box.current?.offsetHeight ?? height,
				},
			});
			return createGrains(canvas, {
				grains: GRAINS,
				field,
				order: () => scrollYProgress.get() * 1.15,
				onLost,
			});
		},
		[scrollYProgress],
	);
	const { isLive, renderer } = useCanvas<GrainsRenderer>(host, { start });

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

	return (
		<section ref={section} {...stylex.props(styles.section)}>
			<div {...stylex.props(styles.screen)}>
				<div ref={host} {...stylex.props(styles.host, !isLive && styles.away)} />
				<div {...stylex.props(page.column, styles.text)}>
					<h2 {...stylex.props(type.statement, styles.title)}>
						{m.grains_title({ total: formatNumber(SUMMARY.total) })}
					</h2>
					<p {...stylex.props(type.lead, type.quiet)}>
						{m.grains_detail({
							active: SUMMARY.activeDays,
							date: formatDay(SUMMARY.busiest.date),
							count: SUMMARY.busiest.count,
						})}
					</p>
				</div>
				<div ref={box} aria-hidden="true" {...stylex.props(styles.box)}>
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
				</div>
				<p {...stylex.props(page.column, type.small, type.quiet, type.numbers, styles.ends)}>
					<span>{formatMonth(SUMMARY.from)}</span>
					<span>{formatMonth(SUMMARY.to)}</span>
				</p>
			</div>
		</section>
	);
};

const TALL_MEDIA = "@media (max-aspect-ratio: 1/1)";

const styles = stylex.create({
	section: { position: "relative", height: "190svh" },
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
		transitionProperty: "opacity",
		transitionDuration: "600ms",
		transitionTimingFunction: ease.out,
	},
	away: { opacity: 0 },
	text: {
		position: "relative",
		display: "grid",
		gap: "1rem",
		paddingBlockStart: "clamp(3.5rem, 11svh, 7rem)",
		pointerEvents: "none",
	},
	title: { maxWidth: "15em" },
	box: {
		position: "relative",
		flexGrow: 1,
		minHeight: 0,
		width: "calc(100% - 2 * clamp(1.25rem, 4vw, 4rem))",
		maxWidth: 1280,
		marginInline: "auto",
		marginBlock: "2.5rem 1rem",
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
	ends: {
		position: "relative",
		display: "flex",
		justifyContent: "space-between",
		paddingBlockEnd: "2rem",
	},
});
