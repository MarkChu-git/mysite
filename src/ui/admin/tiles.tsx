import * as stylex from "@stylexjs/stylex";
import { useState } from "react";

import { Curve, Trend, type Moment } from "./chart.tsx";
import { look } from "./look.stylex.ts";

export interface Metric {
	readonly name: string;
	readonly value: string;
	readonly moments: readonly Moment[];
	readonly format?: (value: number) => string;
}

/** Numbers side by side. The one that is pressed is drawn below them. */
export const Tiles = ({ metrics }: { readonly metrics: readonly Metric[] }) => {
	const [name, setName] = useState(metrics[0]?.name);
	const one = metrics.find((metric) => metric.name === name);
	return (
		<div {...stylex.props(styles.all)}>
			<div role="group" aria-label="指标" {...stylex.props(styles.tiles)}>
				{metrics.map((metric) => (
					<button
						key={metric.name}
						type="button"
						aria-pressed={metric.name === name}
						onClick={() => {
							setName(metric.name);
						}}
						{...stylex.props(styles.tile, metric.name === name && styles.chosen)}
					>
						<span {...stylex.props(styles.name)}>{metric.name}</span>
						<strong {...stylex.props(styles.value)}>{metric.value}</strong>
						<Curve values={metric.moments.map(({ value }) => value)} isLit={metric.name === name} />
					</button>
				))}
			</div>
			{one !== undefined && (
				<section {...stylex.props(styles.chart)}>
					<Trend
						moments={one.moments}
						name={one.name}
						{...(one.format !== undefined && { format: one.format })}
					/>
				</section>
			)}
		</div>
	);
};

const NARROW = "@media (max-width: 860px)";

const styles = stylex.create({
	all: { gridColumn: "1 / -1", display: "grid", gap: 16, minWidth: 0 },
	tiles: {
		display: "grid",
		gridAutoFlow: "column",
		gridAutoColumns: { default: "minmax(0, 1fr)", [NARROW]: "44%" },
		gap: { default: 16, [NARROW]: 8 },
		overflowX: { default: "visible", [NARROW]: "auto" },
		scrollbarWidth: "none",
		// The line around the chosen one is not cut off.
		padding: 1,
		margin: -1,
	},
	tile: {
		display: "grid",
		padding: 16,
		textAlign: "start",
		borderRadius: 16,
		backgroundColor: { default: look.panel, ":hover": look.raised },
		transitionProperty: "background-color, box-shadow",
		transitionDuration: "150ms",
	},
	chosen: { boxShadow: `0 0 0 1px ${look.accent}` },
	name: { fontSize: 14, fontWeight: 500, lineHeight: "20px", color: look.quiet },
	value: {
		marginBottom: 12,
		fontSize: 24,
		fontWeight: 500,
		lineHeight: "34px",
		color: look.text,
		fontVariantNumeric: "tabular-nums",
	},
	chart: {
		minWidth: 0,
		padding: "20px 16px 12px",
		borderRadius: 16,
		backgroundColor: look.panel,
	},
});
