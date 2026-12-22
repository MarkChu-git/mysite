import * as stylex from "@stylexjs/stylex";
import { MotionConfig } from "motion/react";
import { useState } from "react";

import { DEFAULT_PIPELINE, encode, type Pipeline } from "#/domain/pipeline.ts";
import { m } from "#/paraglide/messages.js";

import { Commands } from "./commands.tsx";
import { playGlass } from "./player.ts";
import { Results } from "./results.tsx";
import { Stage } from "./stage.tsx";
import { page, type } from "./type.ts";

interface HeroProps {
	readonly pipeline: Pipeline;
	readonly onChange: (pipeline: Pipeline) => void;
}

export const Hero = ({ pipeline, onChange }: HeroProps) => {
	const key = encode(pipeline);
	// While glass is dragged the page runs ahead of the address, which changes once it is let go.
	const [shown, setShown] = useState({ key, pipeline, isInstant: false });
	if (shown.key !== key) {
		setShown({ key, pipeline, isInstant: shown.isInstant });
	}

	const commit = (next: Pipeline, isInstant = false) => {
		setShown({ key, pipeline: next, isInstant });
		if (encode(next) !== key) {
			playGlass();
			onChange(next);
		}
	};

	return (
		<MotionConfig reducedMotion="user">
			<section {...stylex.props(styles.stage)}>
				<Stage order={shown.pipeline.order} />
				<Commands
					pipeline={shown.pipeline}
					onPreview={(next) => {
						setShown({ key, pipeline: next, isInstant: false });
					}}
					onCommit={(next, by) => {
						commit(next, by === "keyboard");
					}}
				/>
				<p aria-hidden="true" {...stylex.props(type.small, type.quiet, styles.hint)}>
					{m.commands_hint()}
				</p>
			</section>
			<div {...stylex.props(page.column, styles.below)}>
				<div {...stylex.props(styles.intro)}>
					<p {...stylex.props(type.lead)}>{m.intro()}</p>
					<p {...stylex.props(type.small, type.quiet)}>{m.intro_place()}</p>
				</div>
				<Results
					pipeline={shown.pipeline}
					isInstant={shown.isInstant}
					onReset={() => {
						commit(DEFAULT_PIPELINE);
					}}
				/>
			</div>
		</MotionConfig>
	);
};

const styles = stylex.create({
	// The picture is wider than the page, so that its light does not end at an edge.
	stage: { position: "relative", isolation: "isolate", overflowX: "clip" },
	below: {
		display: "grid",
		gridTemplateColumns: {
			default: "minmax(0, 5fr) minmax(0, 8fr)",
			"@media (max-width: 60rem)": "minmax(0, 1fr)",
		},
		alignItems: "baseline",
		gap: "2rem clamp(2rem, 6vw, 6rem)",
		paddingBlockStart: "clamp(1.25rem, 4svh, 2.5rem)",
	},
	hint: {
		maxWidth: { default: "none", "@media (max-width: 44rem)": "24rem" },
		marginInline: "auto",
		marginBlockStart: "0.25rem",
		paddingInline: "1.25rem",
		textAlign: "center",
		textWrap: "balance",
	},
	intro: { display: "grid", gap: "0.75rem", alignContent: "start", maxWidth: "26rem" },
});
