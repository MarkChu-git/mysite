import * as stylex from "@stylexjs/stylex";
import { useHydrated } from "@tanstack/react-router";
import { motion } from "motion/react";

import { PROJECTS, type ProjectId } from "#/content/projects.ts";
import { DEFAULT_PIPELINE, HEAD_MAX, stages, type Pipeline } from "#/domain/pipeline.ts";
import { m } from "#/paraglide/messages.js";

import { Arrow } from "./arrow.tsx";
import { quietControl } from "./controls.ts";
import { formatMonth } from "./format.ts";
import { color, ease } from "./tokens.stylex.ts";
import { type } from "./type.ts";

const DESCRIPTIONS: Readonly<Record<ProjectId, () => string>> = {
	"ai-resume-match": m.project_ai_resume_match,
	"always-ontrack": m.project_always_ontrack,
	davloom: m.project_davloom,
	"fit1051-wiki": m.project_fit1051_wiki,
	"google-forms-ai": m.project_google_forms_ai,
	"ontrack-pair-relay": m.project_ontrack_pair_relay,
	"typesafe-mcp": m.project_typesafe_mcp,
};

interface ResultsProps {
	readonly pipeline: Pipeline;
	/** Changes made from the keyboard are shown at once. */
	readonly isInstant: boolean;
	readonly onChange: (pipeline: Pipeline) => void;
}

export const Results = ({ pipeline, isInstant, onChange }: ResultsProps) => {
	const [first, second, shown] = stages(PROJECTS, pipeline);
	const { order } = pipeline;
	/** What the server has sent is there at once. Only what comes later fades in. */
	const isLater = useHydrated();
	/** `head` cut the list before `grep` could look through all of it. */
	const isEarly = pipeline.grep !== "all" && order.indexOf("head") < order.indexOf("grep");
	const isAll = shown.length === PROJECTS.length;
	const seen = order.indexOf("head") === 0 ? first : second;
	const transition = isInstant
		? { duration: 0 }
		: { duration: 0.32, ease: [0.23, 1, 0.32, 1] as const };
	return (
		<section aria-label={m.results_label()} {...stylex.props(styles.section)}>
			<div {...stylex.props(styles.top)}>
				<p role="status" {...stylex.props(type.small, type.numbers, type.quiet)}>
					{m.results_count({ shown: shown.length, all: PROJECTS.length })}{" "}
					{isEarly && shown.length > 0 && (
						<span {...stylex.props(styles.why)}>
							{m.results_early({ first: "head", second: "grep", count: seen.length })}
						</span>
					)}
				</p>
				{shown.length > 0 && (
					<button
						type="button"
						onClick={() => {
							onChange(
								isAll
									? { ...pipeline, head: DEFAULT_PIPELINE.head }
									: { ...pipeline, grep: "all", head: HEAD_MAX },
							);
						}}
						{...stylex.props(type.small, quietControl.link, styles.more)}
					>
						{isAll ? m.results_fewer() : m.results_all()}
					</button>
				)}
			</div>
			<ol {...stylex.props(styles.list)}>
				{shown.map(({ id, name, href, updated }) => (
					<motion.li
						key={id}
						layout="position"
						initial={isLater && { opacity: 0 }}
						animate={{ opacity: 1 }}
						transition={transition}
					>
						<a href={href} {...stylex.props(styles.row)}>
							<span {...stylex.props(styles.name)}>
								{name}
								<Arrow />
							</span>
							<span {...stylex.props(type.small, styles.about)}>{DESCRIPTIONS[id]()}</span>
							<time dateTime={updated} {...stylex.props(type.small, type.numbers, styles.date)}>
								{formatMonth(updated)}
							</time>
						</a>
					</motion.li>
				))}
			</ol>
			{shown.length === 0 && (
				<div {...stylex.props(styles.empty)}>
					<p {...stylex.props(type.lead)}>{m.results_none({ first: "head", second: "grep" })}</p>
					<button
						type="button"
						onClick={() => {
							onChange(DEFAULT_PIPELINE);
						}}
						{...stylex.props(quietControl.link)}
					>
						{m.results_reset()}
					</button>
				</div>
			)}
		</section>
	);
};

/** A phone whose owner has made text much larger: this is measured in the browser's own text size. */
const LARGE = "@media (max-width: 19rem)";
const NARROW = "@media (max-width: 44rem)";

const styles = stylex.create({
	section: { minWidth: 0 },
	why: { display: "block" },
	list: { borderTopWidth: 1, borderTopStyle: "solid", borderTopColor: color.line },
	row: {
		display: "grid",
		gridTemplateColumns: {
			default: "11.5rem minmax(0, 1fr) auto",
			[NARROW]: "minmax(0, 1fr) auto",
			[LARGE]: "minmax(0, 1fr)",
		},
		columnGap: "1.5rem",
		alignItems: "baseline",
		paddingBlock: "0.8125rem",
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		color: {
			default: color.quiet,
			":hover": { default: null, "@media (hover: hover)": color.text },
			":focus-visible": color.text,
		},
		opacity: { default: 1, ":active": 0.7 },
		transitionProperty: "color",
		transitionDuration: "160ms",
		transitionTimingFunction: ease.out,
	},
	name: { color: color.text, fontWeight: 540, letterSpacing: "-0.01em" },
	about: {
		gridRow: { default: "auto", [NARROW]: "2" },
		gridColumn: { default: "auto", [NARROW]: "1 / -1" },
		textWrap: "pretty",
	},
	date: { textAlign: { default: "end", [LARGE]: "start" } },
	top: {
		display: "flex",
		justifyContent: "space-between",
		alignItems: "baseline",
		gap: "1.5rem",
		paddingBlockEnd: "0.75rem",
	},
	// Its target reaches over the lines around it, and does not push them apart.
	more: { flexShrink: 0, marginBlock: "-0.75rem" },
	empty: {
		paddingBlock: "1.25rem",
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
});
