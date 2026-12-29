/** The charts of the admin pages. */
import * as stylex from "@stylexjs/stylex";
import { areaY, barY, defineChart, lineY, stack } from "@tanstack/charts";
import { crosshair } from "@tanstack/charts/crosshair";
import { d3Curve } from "@tanstack/charts/d3/shape";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { scalePoint } from "@tanstack/charts/scales/point";
import { tooltip } from "@tanstack/charts/tooltip";
import { area, curveMonotoneX, line } from "d3-shape";
import { useId, useMemo } from "react";

import type { Layer } from "#/domain/admin.ts";

import { HUES } from "./hues.ts";
import { look } from "./look.stylex.ts";
import { formatCompact, formatCount, formatTick, formatTime } from "./words.ts";

/** It never goes above or below what was counted. */
const SMOOTH = d3Curve(curveMonotoneX);

const GRID = { stroke: "currentColor", strokeOpacity: 0.09 } as const;

/** A few evenly spread moments, so that their names have room. */
const ticksOf = (moments: readonly string[]): readonly string[] => {
	const every = Math.max(1, Math.ceil(moments.length / 7));
	return moments.filter((_, index) => index % every === 0);
};
const timeAxis = (moments: readonly string[]) => ({
	line: false,
	ticks: { values: ticksOf(moments), format: formatTick, line: false as const, padding: 10 },
});

export interface Moment {
	readonly at: string;
	readonly value: number;
}

interface TrendProps {
	readonly moments: readonly Moment[];
	readonly name: string;
	readonly format?: (value: number) => string;
	readonly hue?: string;
	readonly height?: number;
}

/** One number over time. */
export const Trend = ({
	moments,
	name,
	format = formatCount,
	hue = HUES.blue,
	height = 280,
}: TrendProps) => {
	const definition = useMemo(
		() =>
			defineChart({
				marks: [
					decorative(
						areaY(moments, {
							x: "at",
							y: "value",
							fill: "url(#fade)",
							fillOpacity: 1,
							curve: SMOOTH,
						}),
					),
					lineY(moments, { x: "at", y: "value", stroke: hue, strokeWidth: 2, curve: SMOOTH }),
					crosshair({ x: true, y: false }),
				],
				scales: {
					x: { scale: scalePoint, axis: timeAxis(moments.map(({ at }) => at)) },
					y: {
						scale: scaleLinear,
						nice: true,
						grid: GRID,
						axis: {
							line: false,
							ticks: {
								count: 4,
								format: format === formatCount ? formatCompact : format,
								line: false,
							},
						},
					},
				},
				gradients: [
					{
						id: "fade",
						x1: 0,
						y1: 0,
						x2: 0,
						y2: 1,
						stops: [
							{ offset: 0, color: hue, opacity: 0.34 },
							{ offset: 1, color: hue, opacity: 0 },
						],
					},
				],
				focus: "nearest-x",
				maxFocusDistance: Number.POSITIVE_INFINITY,
				tooltip: {
					use: tooltip,
					format: (point) => `${formatTime(point.datum.at)}\n${name}  ${format(point.datum.value)}`,
				},
			}),
		[format, hue, moments, name],
	);
	return (
		<div {...stylex.props(styles.chart)}>
			<Chart definition={definition} height={height} ariaLabel={`${name}趋势`} />
		</div>
	);
};

export interface Part {
	/** What the rows call it. */
	readonly name: string;
	readonly label: string;
	readonly hue: string;
}

interface StackedProps {
	readonly layers: readonly Layer[];
	readonly parts: readonly Part[];
	readonly name: string;
	readonly height?: number;
}

const stackOf = (layers: readonly Layer[], parts: readonly Part[]) => {
	const labels = new Map(parts.map((part) => [part.name, part.label]));
	const rows = layers.map(({ at, name: part, count }) => ({
		at,
		count,
		part: labels.get(part) ?? part,
	}));
	const order = parts.map(({ label }) => label);
	return defineChart({
		marks: [
			barY(rows, {
				x: "at",
				y: "count",
				color: "part",
				layout: stack({ order }),
				inset: 1,
				maxThickness: 36,
				radius: { end: 4 },
			}),
		],
		scales: {
			x: { scale: scaleBand, axis: timeAxis([...new Set(rows.map(({ at }) => at))]) },
			y: {
				scale: scaleLinear,
				nice: true,
				grid: GRID,
				axis: { line: false, ticks: { count: 4, format: formatCompact, line: false } },
			},
		},
		color: { domain: order, range: parts.map(({ hue }) => hue) },
		focus: "group-x",
		maxFocusDistance: Number.POSITIVE_INFINITY,
		tooltip: {
			use: tooltip,
			formatGroup: (points) =>
				[
					formatTime(points[0]?.datum.at ?? ""),
					...points
						.filter(({ datum }) => datum.count > 0)
						.map(({ datum }) => `${datum.part}  ${formatCount(datum.count)}`),
				].join("\n"),
		},
	});
};

const Legend = ({ layers, parts }: Pick<StackedProps, "layers" | "parts">) => (
	<ul {...stylex.props(styles.legend)}>
		{parts.map(({ name, label, hue }) => (
			<li key={name} {...stylex.props(styles.key)}>
				<span {...stylex.props(styles.swatch)} style={{ backgroundColor: hue }} />
				{label}
				<strong {...stylex.props(styles.total)}>
					{formatCount(
						layers.reduce((sum, layer) => sum + (layer.name === name ? layer.count : 0), 0),
					)}
				</strong>
			</li>
		))}
	</ul>
);

/** What a number over time is made of. */
export const Stacked = ({ layers, parts, name, height = 220 }: StackedProps) => {
	const definition = useMemo(() => stackOf(layers, parts), [layers, parts]);
	return (
		<div {...stylex.props(styles.stacked)}>
			<Legend layers={layers} parts={parts} />
			<div {...stylex.props(styles.chart)}>
				<Chart definition={definition} height={height} ariaLabel={`${name}趋势`} />
			</div>
		</div>
	);
};

interface SparkProps {
	readonly values: readonly number[];
	readonly isTall?: boolean;
}

/** The shape of a number over time, small enough for a line of a table. */
export const Spark = ({ values, isTall = false }: SparkProps) => {
	const most = Math.max(...values, Number.MIN_VALUE);
	return (
		<span aria-hidden="true" {...stylex.props(styles.spark, isTall && styles.tall)}>
			{values.map((value, index) => (
				<span
					// oxlint-disable-next-line react/no-array-index-key -- Its place is all that a part is.
					key={index}
					{...stylex.props(styles.tick, value > 0 && styles.busy)}
					style={{ height: value === 0 ? 2 : `${Math.max(16, (value / most) * 100)}%` }}
				/>
			))}
		</span>
	);
};

const WIDTH = 100;
const HEIGHT = 36;

/** The same as a line, for what stands by itself. */
export const Curve = ({
	values,
	isLit,
}: {
	readonly values: readonly number[];
	readonly isLit: boolean;
}) => {
	const fade = useId();
	const [stroke, fill] = useMemo(() => {
		const most = Math.max(...values, 1);
		const x = (_: number, index: number) => (index / Math.max(1, values.length - 1)) * WIDTH;
		const y = (value: number) => HEIGHT - 2 - (value / most) * (HEIGHT - 4);
		return [
			line<number>(x, y).curve(curveMonotoneX)(values),
			area<number>(x, HEIGHT, y).curve(curveMonotoneX)(values),
		];
	}, [values]);
	return (
		<svg
			viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
			preserveAspectRatio="none"
			aria-hidden="true"
			{...stylex.props(styles.curve, isLit && styles.lit)}
		>
			<linearGradient id={fade} x1="0" y1="0" x2="0" y2="1">
				<stop offset="0" stopColor="currentColor" stopOpacity="0.25" />
				<stop offset="1" stopColor="currentColor" stopOpacity="0" />
			</linearGradient>
			<path d={fill ?? ""} fill={`url(#${fade})`} />
			<path
				d={stroke ?? ""}
				fill="none"
				stroke="currentColor"
				strokeWidth="1.5"
				strokeLinecap="round"
				strokeLinejoin="round"
				vectorEffect="non-scaling-stroke"
			/>
		</svg>
	);
};

const RADIUS = 15.5;
const ROUND = 2 * Math.PI * RADIUS;

/** How much of a whole is done. */
export const Ring = ({
	part,
	whole,
	hue,
}: {
	readonly part: number;
	readonly whole: number;
	readonly hue: string;
}) => (
	<span {...stylex.props(styles.ring)}>
		<svg viewBox="0 0 36 36" width="64" height="64" aria-hidden="true">
			<circle
				cx="18"
				cy="18"
				r={RADIUS}
				fill="none"
				stroke="currentColor"
				strokeOpacity="0.1"
				strokeWidth="3.5"
			/>
			<circle
				cx="18"
				cy="18"
				r={RADIUS}
				fill="none"
				stroke={hue}
				strokeWidth="3.5"
				strokeLinecap="round"
				strokeDasharray={`${(part / whole) * ROUND} ${ROUND}`}
				transform="rotate(-90 18 18)"
			/>
		</svg>
		<strong {...stylex.props(styles.score)}>
			{part}/{whole}
		</strong>
	</span>
);

const styles = stylex.create({
	chart: {
		minWidth: 0,
		color: look.quiet,
		"--ts-chart-tooltip-background": look.raised,
		"--ts-chart-tooltip-color": look.text,
		"--ts-chart-tooltip-border": "1px solid var(--color-border-button-default)",
		"--ts-chart-tooltip-border-radius": "10px",
		"--ts-chart-tooltip-padding": "8px 10px",
		"--ts-chart-tooltip-shadow": "0 8px 32px rgb(0 0 0 / 0.5)",
		"--ts-chart-tooltip-font": "500 12px/1.6 inherit",
	},
	stacked: { display: "grid", gap: 12, minWidth: 0 },
	legend: {
		display: "flex",
		flexWrap: "wrap",
		gap: "4px 20px",
		fontWeight: 500,
		color: look.quiet,
	},
	key: { display: "flex", alignItems: "center", gap: 6 },
	swatch: { width: 8, height: 8, borderRadius: 4 },
	total: { fontWeight: 500, color: look.text, fontVariantNumeric: "tabular-nums" },
	spark: { display: "inline-flex", alignItems: "flex-end", gap: 1, width: 95, height: 18 },
	tall: { width: "100%", height: 40, gap: 3 },
	tick: { flex: "1 1 0", minWidth: 1, borderRadius: 2, backgroundColor: "rgb(255 255 255 / 0.14)" },
	busy: { backgroundColor: look.accent },
	curve: { width: "100%", height: HEIGHT, overflow: "visible", color: "rgb(255 255 255 / 0.35)" },
	lit: { color: look.accent },
	ring: { position: "relative", display: "grid", placeItems: "center", width: 64, height: 64 },
	score: {
		position: "absolute",
		fontSize: 13,
		fontWeight: 600,
	},
});
