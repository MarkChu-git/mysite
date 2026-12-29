import * as stylex from "@stylexjs/stylex";
import { defineChart } from "@tanstack/charts";
import { geoShape } from "@tanstack/charts/geo";
import { Chart } from "@tanstack/charts/react";
import { tooltip } from "@tanstack/charts/tooltip";
import { geoNaturalEarth1 } from "d3-geo";
import countries from "i18n-iso-countries";
import { useMemo } from "react";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import atlas from "world-atlas/countries-110m.json";

import type { Share } from "#/domain/admin.ts";

import { look } from "./look.stylex.ts";
import { formatCount, formatCountry } from "./words.ts";

const topology = atlas as unknown as Topology<{
	countries: GeometryCollection<{ readonly name: string }>;
}>;
/** Nobody lives in Antarctica, and it would take a quarter of the height. */
const LANDS = feature(topology, topology.objects.countries).features.filter(
	({ id }) => id !== "010",
);

const EMPTY = "#262626";

/** Where the visitors are. Loaded by itself, because the borders weigh a lot. */
export default function WorldMap({ shares }: { readonly shares: readonly Share[] }) {
	const most = Math.max(1, ...shares.map(({ count }) => count));
	const definition = useMemo(() => {
		const known = new Map(
			shares.map((share) => [countries.alpha2ToNumeric(share.name) ?? share.name, share]),
		);
		const of = (id: string | number | undefined) => known.get(String(id));
		return defineChart({
			marks: [
				geoShape(LANDS, {
					key: ({ id, properties }) => id ?? properties.name,
					projection: { type: geoNaturalEarth1, fit: "data", inset: 2 },
					// The square root keeps the small ones apart from none at all.
					fill: ({ id }) => {
						const count = of(id)?.count ?? 0;
						return count === 0
							? EMPTY
							: `color-mix(in oklab, #8ec5ff ${Math.round(18 + 82 * Math.sqrt(count / most))}%, #1c2c4a)`;
					},
					stroke: "#171717",
					strokeWidth: 0.6,
				}),
			],
			scales: { x: null, y: null },
			margin: 0,
			tooltip: {
				use: tooltip,
				format: ({ datum }) => {
					const share = of(datum.id);
					return share === undefined
						? datum.properties.name
						: `${formatCountry(share.name)}  ${formatCount(share.count)}`;
				},
			},
		});
	}, [most, shares]);
	return (
		<div {...stylex.props(styles.map)}>
			<Chart definition={definition} aspectRatio={2.05} ariaLabel="访客地理分布" />
		</div>
	);
}

const styles = stylex.create({
	map: {
		minWidth: 0,
		color: look.quiet,
		"--ts-chart-tooltip-background": look.raised,
		"--ts-chart-tooltip-color": look.text,
		"--ts-chart-tooltip-border": "1px solid rgb(255 255 255 / 0.1)",
		"--ts-chart-tooltip-border-radius": "8px",
		"--ts-chart-tooltip-padding": "8px 10px",
	},
});
