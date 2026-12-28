import { useAtomSet, useAtomValue } from "@effect/atom-react";
import * as stylex from "@stylexjs/stylex";
import { useAtom } from "@tanstack/react-store";
import { Cause, Exit, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useEffect, useReducer, useRef, useState, type PointerEvent } from "react";

import { leaveAtom, spectrumAtom } from "#/client/api.ts";
import { textOf, useContent } from "#/client/content.ts";
import { FIRST_PICK, pickAtom } from "#/client/pick.ts";
import { NM_MAX, NM_MIN, BIN_NM, toBins, toCss } from "#/domain/spectrum.ts";
import {
	canSend,
	firstSubmission,
	nextSubmission,
	surelyKept,
	withPending,
	type Counts,
	type Problem,
} from "#/domain/submission.ts";
import { m } from "#/paraglide/messages.js";

import { nameOf } from "./colour-name.ts";
import { formatNumber } from "./format.ts";
import { across, RAINBOW } from "./rainbow.ts";
import { color, ease } from "./tokens.stylex.ts";
import { page, type } from "./type.ts";

/** Fewer visitors than this are not a number to show. */
const ENOUGH = 10;
const NOTHING: Counts = { total: 0, counts: [] };

const PROBLEMS: Readonly<Record<Problem, () => string>> = {
	busy: m.light_busy,
	failed: m.light_failed,
};

/** Half of the thumb, in the size of the text of the page. */
const HALF_THUMB = 1.375;

/** The wavelength at a place on the slider. */
const nmAt = ({ clientX, currentTarget }: PointerEvent<HTMLInputElement>) => {
	const { left, width } = currentTarget.getBoundingClientRect();
	const half = HALF_THUMB * Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
	const part = Math.min(1, Math.max(0, (clientX - left - half) / (width - 2 * half)));
	return Math.round(NM_MIN + part * (NM_MAX - NM_MIN));
};

/**
 * On an iPhone a slider only listens to a finger on its thumb, which is a thin line here. This lets
 * a finger use the whole band, and still scroll over it.
 */
const useFinger = (choose: (nm: number) => void) => {
	const from = useRef<{ readonly x: number; readonly y: number }>(undefined);
	return {
		onPointerDown: ({ pointerType, clientX: x, clientY: y }: PointerEvent) => {
			from.current = pointerType === "touch" ? { x, y } : undefined;
		},
		onPointerMove: (event: PointerEvent<HTMLInputElement>) => {
			const { current } = from;
			if (current && Math.abs(event.clientX - current.x) > Math.abs(event.clientY - current.y)) {
				choose(nmAt(event));
			}
		},
		onPointerUp: (event: PointerEvent<HTMLInputElement>) => {
			if (from.current) {
				choose(nmAt(event));
			}
			from.current = undefined;
		},
		onPointerCancel: () => {
			from.current = undefined;
		},
	};
};

export const Light = () => {
	const loaded = useAtomValue(spectrumAtom);
	const leave = useAtomSet(leaveAtom, { mode: "promiseExit" });
	const [answer, setAnswer] = useState<Counts>();
	const [submission, send] = useReducer(nextSubmission, FIRST_PICK, firstSubmission);
	const { pick, sending, problem } = submission;
	const [wanted, setWanted] = useAtom(pickAtom);
	useEffect(() => {
		send({ type: "pick", nm: wanted });
	}, [wanted]);
	const finger = useFinger(setWanted);
	const kept = surelyKept(submission);
	const known = answer ?? Option.getOrUndefined(AsyncResult.value(loaded));
	const spectrum = withPending(known ?? NOTHING, submission);
	const bins = toBins(spectrum.counts);
	const most = Math.max(1, ...bins);

	const submit = async () => {
		if (!canSend(submission)) {
			return;
		}
		send({ type: "send" });
		const exit = await leave({ payload: { nm: pick } });
		if (Exit.isSuccess(exit)) {
			setAnswer(exit.value);
			send({ type: "kept" });
			return;
		}
		const error = Option.getOrUndefined(Cause.findErrorOption(exit.cause));
		const isBusy = error !== undefined && "_tag" in error && error._tag === "TooManyRequests";
		send({ type: "refused", problem: isBusy ? "busy" : "failed" });
	};

	const status = () => {
		if (problem) {
			return PROBLEMS[problem]();
		}
		if (kept !== undefined && sending === undefined) {
			return m.light_left();
		}
		return spectrum.total < ENOUGH ? "" : m.light_total({ total: formatNumber(spectrum.total) });
	};

	return (
		<section id="light" {...stylex.props(styles.section)}>
			<div {...stylex.props(page.column, styles.text)}>
				<h2 {...stylex.props(type.statement)}>
					{textOf(useContent(), "light_title", m.light_title, {})}
				</h2>
			</div>
			<div {...stylex.props(styles.band)}>
				<div aria-hidden="true" {...stylex.props(styles.lines)}>
					<div {...stylex.props(styles.rainbow)} style={{ backgroundImage: RAINBOW }} />
					{bins.map((count, bin) => {
						const nm = NM_MIN + (bin + 0.5) * BIN_NM;
						const strength = count === 0 ? 0 : 0.3 + 0.7 * (Math.log1p(count) / Math.log1p(most));
						return (
							<i
								key={nm}
								{...stylex.props(styles.line)}
								style={{ left: `${across(nm)}%`, color: toCss(nm), opacity: strength }}
							/>
						);
					})}
					<i
						{...stylex.props(styles.line, styles.mine)}
						style={{ left: `${across(pick)}%`, color: toCss(pick) }}
					/>
				</div>
				<input
					type="range"
					min={NM_MIN}
					max={NM_MAX}
					step={1}
					value={pick}
					aria-label={m.summary_colour()}
					aria-valuetext={nameOf(pick)}
					onChange={({ currentTarget }) => {
						setWanted(currentTarget.valueAsNumber);
					}}
					{...finger}
					{...stylex.props(styles.range)}
				/>
				<div aria-hidden="true" {...stylex.props(styles.scale)}>
					<i {...stylex.props(styles.knob)} style={{ left: `${across(pick)}%` }} />
				</div>
			</div>
			<div {...stylex.props(page.column, styles.controls)}>
				<button
					type="button"
					aria-disabled={!canSend(submission)}
					onClick={() => void submit()}
					{...stylex.props(type.numbers, styles.button)}
				>
					{sending === undefined ? m.light_leave() : m.light_leaving()}
				</button>
				<p role="status" {...stylex.props(type.small, type.numbers, type.quiet, styles.status)}>
					{status()}
				</p>
			</div>
		</section>
	);
};

const HEIGHT = "clamp(16rem, 46svh, 30rem)";
const FADE = "linear-gradient(to bottom, transparent, #000 26%, #000 74%, transparent)";

/* The browsers name the parts of a slider differently, but they all get the same: a clear track and
   a thumb as tall as the band, which the bright line is drawn under. */
const thumb = {
	appearance: "none",
	width: "2.75rem",
	height: HEIGHT,
	// Not `background`: StyleX leaves that out without a word, and an iPhone paints a white thumb.
	backgroundColor: "transparent",
	boxShadow: "none",
	borderWidth: 0,
	borderRadius: 0,
	cursor: "ew-resize",
} as const;

const styles = stylex.create({
	section: { paddingBlock: "clamp(3rem, 9svh, 5rem)" },
	text: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "1rem" },
	// As wide as the text, and half a thumb more at each side.
	band: {
		position: "relative",
		width: "min(100%, 100% - 2 * clamp(1.25rem, 4vw, 4rem) + 2.75rem)",
		maxWidth: "calc(1280px + 2.75rem)",
		height: HEIGHT,
		marginBlock: "2.5rem 3rem",
		marginInline: "auto",
	},
	scale: {
		position: "absolute",
		top: "100%",
		insetInline: "1.375rem",
		height: "2rem",
		pointerEvents: "none",
	},
	// Shows that the line can be moved. The slider above it takes the drag, and lends it its focus.
	knob: {
		position: "absolute",
		top: "-1.25rem",
		width: "1.25rem",
		height: "1.25rem",
		marginInlineStart: "-0.625rem",
		borderRadius: "50%",
		backgroundColor: color.text,
		boxShadow: {
			default: `0 0 0 5px ${color.page}`,
			":is(input:focus-visible + * > *)": `0 0 0 4px ${color.page}, 0 0 0 6px ${color.text}`,
		},
	},
	// Half a thumb is left free at each side, so that a line and the thumb over it always agree.
	lines: { position: "absolute", insetBlock: 0, insetInline: "1.375rem", maskImage: FADE },
	rainbow: {
		position: "absolute",
		inset: 0,
		opacity: 0.13,
	},
	line: {
		position: "absolute",
		insetBlock: 0,
		width: 2,
		marginInlineStart: -1,
		backgroundColor: "currentColor",
		boxShadow:
			"0 0 10px 1px currentColor, 0 0 44px 4px color-mix(in srgb, currentColor 45%, transparent)",
		transitionProperty: "opacity",
		transitionDuration: "600ms",
		transitionTimingFunction: ease.out,
	},
	mine: {
		width: 3,
		marginInlineStart: -1.5,
		backgroundColor: "color-mix(in srgb, currentColor 25%, white)",
		boxShadow:
			"0 0 14px 3px currentColor, 0 0 90px 16px color-mix(in srgb, currentColor 55%, transparent)",
	},
	range: {
		appearance: "none",
		position: "absolute",
		inset: 0,
		width: "100%",
		height: "100%",
		cursor: "ew-resize",
		touchAction: "pan-y",
		outline: "none",
		"::-webkit-slider-runnable-track": { height: HEIGHT, backgroundColor: "transparent" },
		"::-moz-range-track": { height: HEIGHT, backgroundColor: "transparent" },
		"::-webkit-slider-thumb": thumb,
		"::-moz-range-thumb": thumb,
	},
	controls: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "1rem 1.5rem" },
	// It has its place before there is anything to say.
	status: { flex: "1 1 9rem", minHeight: "1lh" },
	button: {
		minHeight: "2.75rem",
		minWidth: "min(10.5rem, 100%)",
		paddingInline: "1.25rem",
		borderRadius: 999,
		color: color.page,
		backgroundColor: {
			default: color.text,
			":hover": { default: null, "@media (hover: hover)": "#fff" },
		},
		fontWeight: 600,
		letterSpacing: "-0.01em",
		opacity: { default: 1, ':is([aria-disabled="true"])': 0.4 },
		transform: {
			default: "none",
			":active": { default: "scale(0.97)", ':is([aria-disabled="true"])': "none" },
		},
		transitionProperty: "transform, opacity",
		transitionDuration: "140ms",
		transitionTimingFunction: ease.out,
	},
});
