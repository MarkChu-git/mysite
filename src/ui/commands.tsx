import * as stylex from "@stylexjs/stylex";
import { Reorder } from "motion/react";
import { useId, type KeyboardEvent, type ReactNode } from "react";

import {
	HEAD_MAX,
	HEAD_MIN,
	move,
	reorder,
	SORT_KEYS,
	TOPICS,
	type Command,
	type Pipeline,
	type SortKey,
	type Topic,
} from "#/domain/pipeline.ts";
import { m } from "#/paraglide/messages.js";

import { color, ease, font } from "./tokens.stylex.ts";

const TOPIC_NAMES: Readonly<Record<Topic, () => string>> = {
	all: m.topic_all,
	ai: m.topic_ai,
	infra: m.topic_infra,
	web: m.topic_web,
	study: m.topic_study,
};

const SORT_NAMES: Readonly<Record<SortKey, () => string>> = {
	recent: m.sort_recent,
	name: m.sort_name,
};

const COUNTS = Array.from({ length: HEAD_MAX - HEAD_MIN + 1 }, (_, index) => index + HEAD_MIN);

/** Where the output of one command becomes the input of the next, in places from the middle. */
const PIPES = [-0.5, 0.5] as const;

interface ChoiceProps<T extends string | number> {
	readonly label: string;
	readonly value: T;
	readonly options: readonly { readonly value: T; readonly name: string }[];
	readonly onPick: (value: T) => void;
}

/** The browser's own menu, set as a word in the command. */
const Choice = <T extends string | number>({ label, value, options, onPick }: ChoiceProps<T>) => (
	<span {...stylex.props(styles.choice)}>
		<select
			aria-label={label}
			value={value}
			onChange={({ currentTarget }) => {
				const picked = options[currentTarget.selectedIndex];
				if (picked) {
					onPick(picked.value);
				}
			}}
			{...stylex.props(styles.select)}
		>
			{options.map((option) => (
				<option key={option.value} value={option.value} {...stylex.props(styles.option)}>
					{option.name}
				</option>
			))}
		</select>
		<svg viewBox="0 0 10 6" aria-hidden="true" {...stylex.props(styles.chevron)}>
			<path d="m1 1 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.4" />
		</svg>
	</span>
);

interface CommandsProps {
	readonly pipeline: Pipeline;
	/** Called while glass is dragged, before the visitor has let go. */
	readonly onPreview: (pipeline: Pipeline) => void;
	readonly onCommit: (pipeline: Pipeline, by: "hand" | "keyboard") => void;
}

export const Commands = ({ pipeline, onPreview, onCommit }: CommandsProps) => {
	const helpId = useId();
	const choices: Readonly<Record<Command, ReactNode>> = {
		grep: (
			<Choice
				label={m.grep_label()}
				value={pipeline.grep}
				options={TOPICS.map((value) => ({ value, name: TOPIC_NAMES[value]() }))}
				onPick={(grep) => {
					onCommit({ ...pipeline, grep }, "hand");
				}}
			/>
		),
		sort: (
			<Choice
				label={m.sort_label()}
				value={pipeline.sort}
				options={SORT_KEYS.map((value) => ({ value, name: SORT_NAMES[value]() }))}
				onPick={(sort) => {
					onCommit({ ...pipeline, sort }, "hand");
				}}
			/>
		),
		head: (
			<Choice
				label={m.head_label()}
				value={pipeline.head}
				options={COUNTS.map((value) => ({ value, name: String(value) }))}
				onPick={(head) => {
					onCommit({ ...pipeline, head }, "hand");
				}}
			/>
		),
	};

	const onKeyDown = (command: Command) => (event: KeyboardEvent) => {
		const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
		if (by !== undefined) {
			event.preventDefault();
			onCommit(move(pipeline, command, by), "keyboard");
		}
	};

	return (
		<div {...stylex.props(styles.stage)}>
			<p id={helpId} hidden>
				{m.commands_help()}
			</p>
			{PIPES.map((place) => (
				<span
					key={place}
					aria-hidden="true"
					{...stylex.props(styles.pipe)}
					style={{ left: `calc(50% + var(--aside) + var(--slot) * ${place})` }}
				>
					|
				</span>
			))}
			<Reorder.Group
				as="ol"
				axis="x"
				values={[...pipeline.order]}
				onReorder={(order) => {
					onPreview(reorder(pipeline, order));
				}}
				aria-label={m.commands_label()}
				{...stylex.props(styles.group)}
			>
				{pipeline.order.map((command, index) => (
					<Reorder.Item
						key={command}
						value={command}
						data-stage={command}
						// The button inside takes the keyboard.
						tabIndex={-1}
						onDragEnd={() => {
							onCommit(pipeline, "hand");
						}}
						transition={{ type: "spring", stiffness: 320, damping: 34 }}
						{...stylex.props(styles.item)}
					>
						<span {...stylex.props(styles.words)}>
							<button
								type="button"
								aria-label={m.move_label({ command, step: index + 1 })}
								aria-describedby={helpId}
								onKeyDown={onKeyDown(command)}
								{...stylex.props(styles.command)}
							>
								{command}
							</button>
							{choices[command]}
						</span>
					</Reorder.Item>
				))}
			</Reorder.Group>
		</div>
	);
};

/** Where a command and its menu do not fit side by side under one glass. */
const TIGHT = "@media (max-width: 52rem), (max-height: 35rem), (max-aspect-ratio: 1/1)";

const styles = stylex.create({
	stage: { position: "relative" },
	pipe: {
		position: "absolute",
		bottom: { default: "0.625rem", [TIGHT]: "2.25rem" },
		width: "2ch",
		marginInlineStart: "-1ch",
		textAlign: "center",
		fontFamily: font.mono,
		color: color.quiet,
	},
	group: {
		position: "relative",
		display: "flex",
		justifyContent: "center",
		marginInline: "var(--aside) calc(-1 * var(--aside))",
		height: {
			default: "calc(var(--unit) * var(--stage-height) + 3.5rem)",
			[TIGHT]: "calc(var(--unit) * var(--stage-height) + 4.5rem)",
		},
	},
	item: {
		display: "flex",
		alignItems: "flex-end",
		justifyContent: "center",
		flexShrink: 0,
		width: "var(--slot)",
		cursor: { default: "grab", ":active": "grabbing" },
		// Up and down still scrolls the page.
		touchAction: "pan-y",
		userSelect: "none",
		WebkitUserSelect: "none",
	},
	words: {
		display: "flex",
		flexDirection: { default: "row", [TIGHT]: "column" },
		alignItems: { default: "baseline", [TIGHT]: "center" },
		columnGap: "0.5rem",
		minHeight: "2.75rem",
		paddingInline: "0.5rem",
		borderRadius: 8,
		// Words that are carried over others hide them.
		backgroundColor: { default: "transparent", ":active": color.page },
	},
	command: {
		fontFamily: font.mono,
		fontSize: "min(1rem, 5.5vw)",
		fontWeight: 500,
		minHeight: { default: "2.75rem", [TIGHT]: "1.75rem" },
		cursor: "inherit",
		borderRadius: 4,
	},
	choice: {
		position: "relative",
		// The word and its choice are one thing.
		marginBlockStart: { default: 0, [TIGHT]: "-0.625rem" },
		display: "inline-flex",
		alignItems: "center",
		color: {
			default: color.quiet,
			":hover": { default: null, "@media (hover: hover)": color.text },
			":focus-within": color.text,
		},
		transitionProperty: "color",
		transitionDuration: "160ms",
		transitionTimingFunction: ease.out,
	},
	select: {
		appearance: "none",
		fieldSizing: "content",
		// Three have to fit beside each other, whatever the size of text.
		maxWidth: { default: "9rem", [TIGHT]: "var(--slot)" },
		minHeight: "2.75rem",
		paddingInlineEnd: "min(1rem, 4.5vw)",
		borderRadius: 4,
		textAlign: { default: "start", [TIGHT]: "center" },
		cursor: "pointer",
		fontSize: "min(1rem, 5vw)",
		textOverflow: "ellipsis",
	},
	option: { color: color.text, backgroundColor: color.raised },
	chevron: {
		position: "absolute",
		insetInlineEnd: 0,
		width: "min(0.625rem, 3vw)",
		pointerEvents: "none",
	},
});
