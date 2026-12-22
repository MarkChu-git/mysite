import * as stylex from "@stylexjs/stylex";
import { useCallback, useEffect, useRef } from "react";

import { NAME } from "#/content/site.ts";
import type { Command, Pipeline } from "#/domain/pipeline.ts";
import type { StageLayout, StageRenderer } from "#/scene/stage/renderer.ts";
import { useCanvas } from "#/scene/use-canvas.ts";

import { color, ease } from "./tokens.stylex.ts";

const TALL = "(max-aspect-ratio: 1/1)";

/** Which glass stands for which command. */
const GLASS = { grep: "prism", sort: "reeds", head: "lens" } as const satisfies Record<
	Command,
	keyof StageLayout
>;

const centre = (element: Element, left: number, top: number) => {
	const box = element.getBoundingClientRect();
	return { x: box.left + box.width / 2 - left, y: box.top + box.height / 2 - top };
};

/** Reads where the page has put the word and the three commands. */
const measure = (host: HTMLElement): StageLayout => {
	const { left, top } = host.getBoundingClientRect();
	const find = (name: string) => {
		const element = document.querySelector(`[data-stage="${name}"]`);
		return element ? centre(element, left, top) : { x: 0, y: 0 };
	};
	const word = document.querySelector('[data-stage="word"]');
	const { x: middle, y } = find("word");
	const em = word ? Number.parseFloat(getComputedStyle(word).fontSize) : 1;
	const isTall = matchMedia(TALL).matches;
	const place = (command: Command) => {
		const { x } = find(command);
		// With the word on two lines, the middle glass stands on the lower one and its neighbours on
		// the upper one, so that some of each name is always clear.
		const side = Math.min(1, Math.abs(x - middle) / (em * 0.78));
		return { x, y: isTall ? y + (0.5 - side) * em * 0.8 : y };
	};
	return {
		word: { x: middle, y },
		em,
		floor: isTall ? 1.06 : 0.6,
		size: isTall ? 0.5 : 0.62,
		[GLASS.grep]: place("grep"),
		[GLASS.sort]: place("sort"),
		[GLASS.head]: place("head"),
	};
};

export const Stage = ({ order }: { readonly order: Pipeline["order"] }) => {
	const host = useRef<HTMLDivElement>(null);
	const start = useCallback(async (canvas: HTMLCanvasElement, onLost: () => void) => {
		const [{ createStage }] = await Promise.all([
			import("#/scene/stage/renderer.ts"),
			document.fonts.load("620 100px 'Mona Sans Variable'"),
		]);
		const element = canvas.parentElement;
		if (!element) {
			throw new Error("The canvas has left the page");
		}
		return createStage(canvas, {
			lines: matchMedia(TALL).matches ? NAME.split(" ") : [NAME],
			family: "'Mona Sans Variable'",
			layout: () => measure(element),
			onLost,
		});
	}, []);
	const { isLive, isStill, renderer } = useCanvas<StageRenderer>(host, { start });

	useEffect(() => {
		const onPointer = ({ clientX, clientY }: PointerEvent) => {
			renderer.current?.point((clientX / innerWidth) * 2 - 1, 1 - (clientY / innerHeight) * 2);
		};
		addEventListener("pointermove", onPointer, { passive: true });
		return () => {
			removeEventListener("pointermove", onPointer);
		};
	}, [renderer]);

	const picture = order.join("-");
	return (
		<>
			<h1 {...stylex.props(styles.name)}>
				<span data-stage="word" {...stylex.props(styles.line)}>
					{NAME}
				</span>
			</h1>
			{isStill && (
				<picture>
					<source media={TALL} srcSet={`/stage/${picture}-tall.avif`} />
					<img alt="" src={`/stage/${picture}-wide.avif`} {...stylex.props(styles.still)} />
				</picture>
			)}
			<div ref={host} {...stylex.props(styles.host, !isLive && styles.away)} />
		</>
	);
};

const styles = stylex.create({
	/* Set as text so that it is there before, and without, the picture that covers it. */
	name: {
		position: "absolute",
		left: "50%",
		top: "calc(var(--em) * var(--word-y))",
		fontSize: "var(--em)",
		fontWeight: 620,
		lineHeight: 0.86,
		letterSpacing: "-0.04em",
		textAlign: "center",
		whiteSpace: { default: "nowrap", "@media (max-aspect-ratio: 1/1)": "normal" },
		width: { default: "max-content", "@media (max-aspect-ratio: 1/1)": "min-content" },
		transform: "translate(-50%, -50%)",
	},
	line: { display: "block" },
	still: {
		position: "absolute",
		left: "50%",
		top: "calc(var(--em) * -0.42)",
		width: "auto",
		height: "calc(var(--em) * (var(--stage-height) + 0.75))",
		maxWidth: "none",
		transform: "translateX(-50%)",
		pointerEvents: "none",
	},
	host: {
		position: "absolute",
		insetInline: "calc(50% - 50vw)",
		top: "calc(var(--em) * -0.42)",
		height: "calc(var(--em) * (var(--stage-height) + 0.75))",
		backgroundColor: color.page,
		transitionProperty: "opacity",
		transitionDuration: "900ms",
		transitionTimingFunction: ease.out,
		pointerEvents: "none",
	},
	away: { opacity: 0 },
});
