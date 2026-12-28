import * as stylex from "@stylexjs/stylex";
import { useState } from "react";

import { Spark, Trend, type Moment } from "./chart.tsx";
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
		<section {...stylex.props(styles.panel)}>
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
						<Spark
							isTall
							values={metric.moments.map(({ value }) => value)}
							{...(metric.name !== name && { hue: "rgb(255 255 255 / 0.3)" })}
						/>
					</button>
				))}
			</div>
			{one !== undefined && (
				<div {...stylex.props(styles.chart)}>
					<Trend
						moments={one.moments}
						name={one.name}
						{...(one.format !== undefined && { format: one.format })}
					/>
				</div>
			)}
		</section>
	);
};

const NARROW = "@media (max-width: 860px)";

const styles = stylex.create({
	panel: {
		gridColumn: "1 / -1",
		minWidth: 0,
		overflow: "hidden",
		backgroundColor: look.panel,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: look.line,
		borderRadius: 10,
	},
	tiles: {
		display: "grid",
		gridAutoFlow: "column",
		gridAutoColumns: { default: "minmax(0, 1fr)", [NARROW]: "42%" },
		overflowX: "auto",
	},
	tile: {
		display: "grid",
		gap: 4,
		padding: "14px 16px",
		textAlign: "start",
		borderStyle: "solid",
		borderColor: look.line,
		borderWidth: 0,
		borderInlineEndWidth: { default: 1, ":last-child": 0 },
		borderBottomWidth: 1,
		boxShadow: "inset 0 2px transparent",
		backgroundColor: { default: null, ":hover": look.hover },
	},
	chosen: {
		backgroundColor: look.hover,
		borderBottomColor: "transparent",
		boxShadow: `inset 0 2px ${look.accent}`,
	},
	name: { fontSize: 12, color: look.quiet },
	value: {
		marginBottom: 6,
		fontSize: 24,
		fontWeight: 600,
		lineHeight: 1.2,
		letterSpacing: "-0.025em",
		color: look.text,
		fontVariantNumeric: "tabular-nums",
	},
	chart: { padding: "16px 16px 12px" },
});
