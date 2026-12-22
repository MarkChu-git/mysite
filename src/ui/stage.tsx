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
	const word = document.querySelector<HTMLElement>('[data-stage="word"]');
	const { x, y } = find("word");
	return {
		word: { x, y },
		em: word ? Number.parseFloat(getComputedStyle(word).fontSize) : 1,
		[GLASS.grep]: { x: find("grep").x, y },
		[GLASS.sort]: { x: find("sort").x, y },
		[GLASS.head]: { x: find("head").x, y },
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
	const { isLive, renderer } = useCanvas<StageRenderer>(host, { start });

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
			<picture>
				<source media={TALL} srcSet={`/stage/${picture}-tall.avif`} />
				<img
					alt=""
					src={`/stage/${picture}-wide.avif`}
					fetchPriority="high"
					{...stylex.props(styles.still, isLive && styles.away)}
				/>
			</picture>
			<div ref={host} {...stylex.props(styles.host, !isLive && styles.away)} />
		</>
	);
};

const styles = stylex.create({
	/* Set as text so that it is there before, and without, the picture that covers it. */
	name: {
		position: "absolute",
		left: "50%",
		top: "calc(var(--em) * 0.82)",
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
		height: "calc(var(--em) * 2.25)",
		maxWidth: "none",
		transform: "translateX(-50%)",
		pointerEvents: "none",
	},
	host: {
		position: "absolute",
		insetInline: "calc(50% - 50vw)",
		top: "calc(var(--em) * -0.42)",
		height: "calc(var(--em) * 2.25)",
		backgroundColor: color.page,
		transitionProperty: "opacity",
		transitionDuration: "900ms",
		transitionTimingFunction: ease.out,
		pointerEvents: "none",
	},
	away: { opacity: 0 },
});
