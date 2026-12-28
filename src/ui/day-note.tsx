import * as stylex from "@stylexjs/stylex";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";

import { activeDays, closestDay, YEAR_DAYS, type Contributions } from "#/domain/contributions.ts";
import { m } from "#/paraglide/messages.js";

import { formatDay } from "./format.ts";
import { color, ease } from "./tokens.stylex.ts";
import { type } from "./type.ts";

/** How far beside the lines a press still means one of them, in CSS pixels. */
const NEAR = 24;

interface DayNoteProps {
	readonly history: Contributions;
	readonly rows: number;
	/** Whether time runs down the screen. */
	readonly isTall: () => boolean;
	/** Whether the grains have found their days. */
	readonly isSettled: () => boolean;
}

interface Shown {
	/** The place in the list of days with something on them. */
	readonly at: number;
	/** Whether it stays there when the pointer goes on. */
	readonly isKept: boolean;
}

interface StepProps {
	readonly name: string;
	readonly d: string;
	readonly isEnd: boolean;
	readonly go: () => void;
}

const Step = ({ name, d, isEnd, go }: StepProps) => (
	<button
		type="button"
		aria-label={name}
		aria-disabled={isEnd}
		onClick={go}
		{...stylex.props(styles.step)}
	>
		<svg viewBox="0 0 16 16" aria-hidden="true" {...stylex.props(styles.arrow)}>
			<path d={d} />
		</svg>
	</button>
);

/**
 * Says what one day had. A mouse reads the days as it goes over them; a press keeps one, with a way
 * to its neighbours. It lies over the lines, and fills their box.
 */
export const DayNote = ({ history, rows, isTall, isSettled }: DayNoteProps) => {
	const days = useMemo(() => activeDays(history), [history]);
	const box = useRef<HTMLDivElement>(null);
	const note = useRef<HTMLDivElement>(null);
	const [shown, setShown] = useState<Shown>();
	const day = shown && days[shown.at];
	const last = days.length - 1;

	useEffect(() => {
		const listening = new AbortController();
		const { signal } = listening;
		const isInNote = ({ target }: Event) =>
			target instanceof Node && note.current?.contains(target) === true;
		/** The day at a place in the window, if that is on the lines. */
		const dayAt = ({ target, clientX, clientY }: MouseEvent) => {
			const element = box.current;
			const isHere = target instanceof Node && element?.closest("section")?.contains(target);
			if (!element || isHere !== true || !isSettled()) {
				return;
			}
			const { left, top, width, height } = element.getBoundingClientRect();
			const [x, y] = [clientX - left, clientY - top];
			if (x < -NEAR || y < -NEAR || x > width + NEAR || y > height + NEAR) {
				return;
			}
			const [along, across] = isTall() ? [y / height, x / width] : [x / width, y / height];
			// oxlint-disable-next-line consistent-return -- nothing is what the ways out above return
			return closestDay(days, { row: Math.floor(across * rows), day: along * YEAR_DAYS - 0.5 });
		};
		document.addEventListener(
			"click",
			(event) => {
				if (!isInNote(event)) {
					const at = dayAt(event);
					setShown(at === undefined ? undefined : { at, isKept: true });
				}
			},
			{ signal },
		);
		document.addEventListener(
			"pointermove",
			(event) => {
				if (event.pointerType !== "mouse" || isInNote(event)) {
					return;
				}
				const at = dayAt(event);
				if (box.current) {
					box.current.style.cursor = at === undefined ? "" : "pointer";
				}
				setShown((now) =>
					now?.isKept === true || now?.at === at
						? now
						: at === undefined
							? undefined
							: { at, isKept: false },
				);
			},
			{ passive: true, signal },
		);
		document.addEventListener(
			"keydown",
			({ key }) => {
				if (key === "Escape") {
					setShown(undefined);
				}
			},
			{ signal },
		);
		return () => {
			listening.abort();
		};
	}, [days, isSettled, isTall, rows]);

	const step = (by: number) => () => {
		setShown((now) => now && { at: Math.min(last, Math.max(0, now.at + by)), isKept: true });
	};
	const said = day && m.grains_day({ count: day.count, date: formatDay(day.date) });
	const place = day && {
		"--along": `${((day.day + 0.5) / YEAR_DAYS) * 100}%`,
		"--row": `${(day.row / rows) * 100}%`,
		"--rows": `${100 / rows}%`,
	};
	const isLate = day !== undefined && day.day > YEAR_DAYS / 2;
	return (
		<div ref={box} style={place as CSSProperties | undefined} {...stylex.props(styles.box)}>
			{/* The hand takes the days themselves. This is for the keyboard. */}
			<input
				type="range"
				min={0}
				max={last}
				value={shown?.at ?? last}
				aria-label={m.grains_pick()}
				aria-valuetext={said ?? m.grains_none()}
				onFocus={({ currentTarget }) => {
					if (currentTarget.matches(":focus-visible")) {
						setShown((now) => now ?? { at: last, isKept: true });
					}
				}}
				onChange={({ currentTarget }) => {
					setShown({ at: currentTarget.valueAsNumber, isKept: true });
				}}
				{...stylex.props(styles.keys)}
			/>
			{shown && day && (
				<>
					<i aria-hidden="true" {...stylex.props(styles.mark)} />
					<div ref={note} {...stylex.props(type.small, styles.note, isLate && styles.late)}>
						{shown.isKept && (
							<Step
								name={m.grains_before()}
								d="M10 3 5 8l5 5"
								isEnd={shown.at === 0}
								go={step(-1)}
							/>
						)}
						<p {...stylex.props(type.numbers, styles.said)}>{said}</p>
						{shown.isKept && (
							<Step
								name={m.grains_after()}
								d="m6 3 5 5-5 5"
								isEnd={shown.at === last}
								go={step(1)}
							/>
						)}
					</div>
				</>
			)}
		</div>
	);
};

const TALL = "@media (max-aspect-ratio: 1/1)";

const styles = stylex.create({
	box: { position: "absolute", inset: 0 },
	keys: {
		appearance: "none",
		position: "absolute",
		inset: "-0.5rem",
		width: "calc(100% + 1rem)",
		height: "calc(100% + 1rem)",
		borderRadius: 12,
		opacity: { default: 0, ":focus-visible": 1 },
		pointerEvents: "none",
		"::-webkit-slider-thumb": { appearance: "none", width: 1, height: 1, opacity: 0 },
		"::-moz-range-thumb": { opacity: 0 },
	},
	// A thin line through the day, over the whole breadth of its year.
	mark: {
		position: "absolute",
		left: { default: "var(--along)", [TALL]: "var(--row)" },
		top: { default: "var(--row)", [TALL]: "var(--along)" },
		width: { default: 1, [TALL]: "var(--rows)" },
		height: { default: "var(--rows)", [TALL]: 1 },
		backgroundColor: "var(--light)",
		opacity: 0.7,
		pointerEvents: "none",
	},
	// Beside its day, on the side with more room. Where time runs down, under it or above it.
	note: {
		position: "absolute",
		zIndex: 1,
		display: "flex",
		alignItems: "center",
		left: { default: "calc(var(--along) + 0.75rem)", [TALL]: "50%" },
		right: "auto",
		top: {
			default: "calc(var(--row) + var(--rows) / 2)",
			[TALL]: "calc(var(--along) + 0.75rem)",
		},
		bottom: "auto",
		transform: { default: "translateY(-50%)", [TALL]: "translateX(-50%)" },
		width: "max-content",
		maxWidth: "min(24rem, 100vw - 2.5rem)",
		minHeight: "2.75rem",
		borderRadius: 14,
		color: color.text,
		backgroundColor: color.raised,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
	},
	late: {
		left: { default: "auto", [TALL]: "50%" },
		right: { default: "calc(100% - var(--along) + 0.75rem)", [TALL]: "auto" },
		top: { default: "calc(var(--row) + var(--rows) / 2)", [TALL]: "auto" },
		bottom: { default: "auto", [TALL]: "calc(100% - var(--along) + 0.75rem)" },
	},
	said: {
		fontWeight: 600,
		textAlign: "center",
		paddingInline: { default: "0.875rem", ":not(:only-child)": 0 },
	},
	step: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		width: "2.75rem",
		height: "2.75rem",
		borderRadius: 999,
		outlineOffset: -4,
		color: {
			default: color.quiet,
			":hover": { default: null, "@media (hover: hover)": color.text },
		},
		opacity: { default: 1, ':is([aria-disabled="true"])': 0.35 },
		transitionProperty: "color",
		transitionDuration: "160ms",
		transitionTimingFunction: ease.out,
	},
	arrow: { width: "1rem", fill: "none", stroke: "currentColor", strokeWidth: 1.4 },
});
