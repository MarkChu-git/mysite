import * as stylex from "@stylexjs/stylex";
import type { ReactNode } from "react";

import type { ProjectId } from "#/content/projects.ts";
import { toCss } from "#/domain/spectrum.ts";

import { color } from "./tokens.stylex.ts";

/*
 * What each project does, drawn with lines and light. All of them share one picture of 320 by 200, and
 * three parts: lines that are always there, light that runs along them, and places that light up.
 */

const RED = toCss(640);

interface LightProps {
	readonly d: string;
	/** Where in its round the light is when the drawing is still, from 0 to 1. */
	readonly at: number;
	readonly colour?: string;
	readonly seconds?: number;
}

/** A short piece of light that runs along a path. */
const Light = ({ d, at, colour, seconds = 3.2 }: LightProps) => (
	<path
		d={d}
		pathLength={100}
		{...stylex.props(styles.light)}
		style={{
			animationDuration: `${seconds}s`,
			animationDelay: `${-at * seconds}s`,
			...(colour !== undefined && { stroke: colour, color: colour }),
		}}
	/>
);

const Lines = ({ d, isBright = false }: { readonly d: string; readonly isBright?: boolean }) => (
	<path d={d} {...stylex.props(styles.line, isBright && styles.bright)} />
);

/** Something that lights up once in every round. */
const Lit = ({ at, children }: { readonly at: number; readonly children: ReactNode }) => (
	<g {...stylex.props(styles.lit)} style={{ animationDelay: `${-at * 4.8}s` }}>
		{children}
	</g>
);

const range = (length: number): readonly number[] => Array.from({ length }, (_, index) => index);

/** Decisions come from the left. The gate lets them through, all but one. */
const Gate = () => {
	/** How high each lane is, and where the light on it stands. */
	const lanes = [
		[36, 0.35],
		[68, 0.78],
		[100, 0.72],
		[132, 0.6],
		[164, 0.9],
	] as const;
	const stopped = 100;
	return (
		<>
			{lanes.map(([y]) => (
				<Lines key={y} d={`M20 ${y}H146${y === stopped ? "" : `M174 ${y}H300`}`} />
			))}
			{range(6).map((reed) => (
				<Lines key={reed} isBright d={`M${150 + reed * 4} 18V182`} />
			))}
			{lanes.map(([y, at]) =>
				y === stopped ? (
					<g key={y}>
						<Light d={`M20 ${y}H146`} at={at} colour={RED} />
						<circle cx={146} cy={y} r={3.5} fill={RED} />
					</g>
				) : (
					<Light key={y} d={`M20 ${y}H300`} at={at} />
				),
			)}
		</>
	);
};

/** One light goes from desk to desk. */
const Desks = () => {
	const rows = [34, 74, 114, 154];
	const lit = [2, 5, 6, 11, 13, 16];
	return (
		<>
			<circle cx={46} cy={100} r={18} {...stylex.props(styles.line, styles.bright)} />
			<circle cx={46} cy={100} r={6} {...stylex.props(styles.fill)} />
			{rows.map((y, row) => {
				const d = `M64 100C100 100 96 ${y + 12} 138 ${y + 12}`;
				return (
					<g key={y}>
						<Lines d={d} />
						<Light d={d} at={0.2 + row * 0.21} />
						{range(5).map((column) => {
							const box = { x: 142 + column * 32, y, width: 24, height: 24, rx: 6 };
							const place = lit.indexOf(row * 5 + column);
							return (
								<g key={column}>
									<rect {...box} {...stylex.props(styles.line)} />
									{place !== -1 && (
										<Lit at={place / lit.length}>
											<rect {...box} {...stylex.props(styles.fill)} />
										</Lit>
									)}
								</g>
							);
						})}
					</g>
				);
			})}
		</>
	);
};

/** Files are woven into one cloth, from either side. */
const Loom = () => {
	const warps = range(17).map((index) => 32 + index * 16);
	const wefts = range(8).map((index) => 30 + index * 20);
	return (
		<>
			<Lines d={warps.map((x) => `M${x} 14V186`).join("")} />
			{wefts.map((y, row) => (
				<g key={y}>
					<Lines isBright d={`M12 ${y}H308`} />
					<Light
						d={row % 2 === 0 ? `M12 ${y}H308` : `M308 ${y}H12`}
						at={(row * 0.37) % 1}
						seconds={4}
					/>
				</g>
			))}
			{/* Every other thread goes over. */}
			{wefts.map((y, row) => {
				const d = warps
					.filter((_, column) => (column + row) % 2 === 0)
					.map((x) => `M${x} ${y - 6}V${y + 6}`)
					.join("");
				return (
					<g key={y}>
						<path d={d} {...stylex.props(styles.gap)} />
						<Lines d={d} />
					</g>
				);
			})}
		</>
	);
};

/** A card on the board. */
const box = (column: number, row: number) => ({
	x: 28 + column * 92 + 10,
	y: 34 + row * 46,
	width: 60,
	height: 34,
	rx: 6,
});

/** Work moves over the board, from what is planned to what is done. */
const Board = () => {
	const columns = [28, 120, 212];
	/** Where each card lies: its column, and its place from the top. */
	const cards = [
		[0, 0],
		[0, 1],
		[0, 2],
		[1, 0],
		[1, 2],
		[2, 0],
		[2, 1],
	] as const;
	const paths = ["M98 51C109 51 109 97 120 97H130", "M190 143C201 143 201 97 212 97H222"];
	return (
		<>
			{columns.map((x) => (
				<rect key={x} x={x} y={20} width={80} height={160} rx={12} {...stylex.props(styles.line)} />
			))}
			{cards.map(([column, row], index) => (
				<g key={`${column} ${row}`}>
					<rect {...box(column, row)} {...stylex.props(styles.line, styles.bright)} />
					{column === 2 && (
						<Lit at={0.2 + index * 0.17}>
							<rect {...box(column, row)} {...stylex.props(styles.fill)} />
						</Lit>
					)}
				</g>
			))}
			<rect {...box(1, 1)} strokeDasharray="3 4" {...stylex.props(styles.line)} />
			{paths.map((d, index) => (
				<Light key={d} d={d} at={0.45 + index * 0.3} />
			))}
		</>
	);
};

/** Numbers from 0 to 1 that are always the same for a word, and different for the next one. */
const numbersOf = (word: string, length: number): readonly number[] => {
	let seed = 7;
	for (const letter of word) {
		seed = (seed * 31 + (letter.codePointAt(0) ?? 0)) % 65_537;
	}
	return range(length).map(() => {
		seed = (seed * 75 + 74) % 65_537;
		return seed / 65_537;
	});
};

/**
 * A project that the owner added without a deployment, so nobody has drawn it yet. Two ways cross
 * between places, and where the places are comes from its id.
 */
const Ways = ({ id }: { readonly id: string }) => {
	const heights = numbersOf(id, 12).map((part) => Math.round(28 + part * 144));
	const ways = [heights.slice(0, 6), heights.slice(6)].map((all) =>
		all.map((y, index) => [30 + index * 52, y] as const),
	);
	return ways.map((places, way) => {
		const d = places
			.map(([x, y], index) => {
				const [, before = y] = places[index - 1] ?? [];
				return index === 0 ? `M${x} ${y}` : `C${x - 26} ${before} ${x - 26} ${y} ${x} ${y}`;
			})
			.join("");
		return (
			<g key={d}>
				<Lines isBright={way === 0} d={d} />
				<Light d={d} at={0.35 + way * 0.4} seconds={4} />
				{places.map(([x, y], index) => (
					<g key={x}>
						<circle cx={x} cy={y} r={7} {...stylex.props(styles.line, styles.bright)} />
						<Lit at={(index + way * 3) / 6}>
							<circle cx={x} cy={y} r={3} {...stylex.props(styles.fill)} />
						</Lit>
					</g>
				))}
			</g>
		);
	});
};

const FIGURES: Readonly<Record<ProjectId, () => ReactNode>> = {
	"always-ontrack": Desks,
	davloom: Loom,
	ontask: Board,
	"typesafe-mcp": Gate,
};

const isDrawn = (id: string): id is ProjectId => Object.hasOwn(FIGURES, id);

export const Figure = ({ id }: { readonly id: string }) => {
	const Drawing = isDrawn(id) ? FIGURES[id] : undefined;
	return (
		<svg viewBox="0 0 320 200" aria-hidden="true" {...stylex.props(styles.figure)}>
			{Drawing ? <Drawing /> : <Ways id={id} />}
		</svg>
	);
};

const CALM = "@media (prefers-reduced-motion: reduce)";
const run = stylex.keyframes({ from: { strokeDashoffset: 112 }, to: { strokeDashoffset: 0 } });
const lit = stylex.keyframes({
	"0%": { opacity: 0.12 },
	"8%": { opacity: 1 },
	"70%": { opacity: 1 },
	"90%": { opacity: 0.12 },
});

const styles = stylex.create({
	figure: { width: "100%", height: "100%" },
	line: { fill: "none", stroke: "rgb(244 244 242 / 0.2)", strokeWidth: 1 },
	bright: { stroke: "rgb(244 244 242 / 0.5)" },
	gap: { fill: "none", stroke: color.raised, strokeWidth: 5 },
	fill: { fill: "var(--light)" },
	// Whoever shows the drawing says with --play whether it moves.
	light: {
		fill: "none",
		color: "var(--light)",
		stroke: "var(--light)",
		strokeWidth: 1.75,
		strokeLinecap: "round",
		strokeDasharray: "12 100",
		filter: "drop-shadow(0 0 4px currentColor)",
		animationName: run,
		strokeDashoffset: -44,
		animationTimingFunction: "linear",
		animationIterationCount: "infinite",
		// Stopped, each light keeps a place of its own.
		animationPlayState: { default: "var(--play, running)", [CALM]: "paused" },
	},
	lit: {
		animationName: lit,
		animationDuration: "4.8s",
		animationIterationCount: "infinite",
		// Stopped, each light keeps a place of its own.
		animationPlayState: { default: "var(--play, running)", [CALM]: "paused" },
	},
});
