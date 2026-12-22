import * as stylex from "@stylexjs/stylex";
import { useCallback, useEffect, useRef } from "react";

import { NAME } from "#/content/site.ts";
import type { Command, Pipeline } from "#/domain/pipeline.ts";
import type { StageLayout, StageRenderer } from "#/scene/stage/renderer.ts";
import { useCanvas } from "#/scene/use-canvas.ts";

import { color, ease } from "./tokens.stylex.ts";

/** Which glass stands for which command. */
const GLASS = { grep: "prism", sort: "reeds", head: "lens" } as const satisfies Record<
	Command,
	keyof StageLayout
>;

const LINE_HEIGHT = 0.86;
/** How far the picture goes on below the middle of the glass. */
const BELOW = 1.01;

const centre = (element: Element, left: number, top: number) => {
	const box = element.getBoundingClientRect();
	return { x: box.left + box.width / 2 - left, y: box.top + box.height / 2 - top };
};

const sizeOf = (element: Element | null): number =>
	element ? Number.parseFloat(getComputedStyle(element).fontSize) : 1;

/** Reads where the page has put the word and the three commands. */
const measure = (host: HTMLElement): StageLayout => {
	const { left, top, height } = host.getBoundingClientRect();
	const find = (name: string) => {
		const element = document.querySelector(`[data-stage="${name}"]`);
		return element ? centre(element, left, top) : { x: 0, y: 0 };
	};
	const word = document.querySelector<HTMLElement>('[data-stage="word"]');
	const em = sizeOf(word);
	const unit = sizeOf(host);
	return {
		word: find("word"),
		em,
		lines: word && word.offsetHeight > em * LINE_HEIGHT * 1.5 ? NAME.split(" ") : [NAME],
		unit,
		table: height - unit * BELOW,
		[GLASS.grep]: find("grep").x,
		[GLASS.sort]: find("sort").x,
		[GLASS.head]: find("head").x,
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
	useEffect(() => {
		renderer.current?.refresh();
		// oxlint-disable-next-line react/exhaustive-effect-dependencies -- a new order is the reason to draw
	}, [picture, renderer]);

	return (
		<>
			<h1 {...stylex.props(styles.name)}>
				<span data-stage="word" {...stylex.props(styles.line)}>
					{NAME}
				</span>
			</h1>
			{isStill && (
				<picture>
					<source media="(max-aspect-ratio: 1/1)" srcSet={`/stage/tall/${picture}.avif`} />
					<img
						alt=""
						src={`/stage/${picture}.avif`}
						{...stylex.props(styles.scene, styles.still)}
					/>
				</picture>
			)}
			<div ref={host} {...stylex.props(styles.scene, styles.host, !isLive && styles.away)} />
		</>
	);
};

const styles = stylex.create({
	/* Set as text so that it is there before, and without, the picture that covers it. */
	name: {
		position: "absolute",
		left: "50%",
		top: "calc(var(--unit) * var(--word-y))",
		fontSize: "var(--em)",
		fontWeight: 620,
		lineHeight: LINE_HEIGHT,
		letterSpacing: "-0.04em",
		textAlign: "center",
		whiteSpace: { default: "nowrap", "@media (max-aspect-ratio: 1/1)": "normal" },
		// As narrow as the words allow, which puts each on a line of its own.
		width: { default: "max-content", "@media (max-aspect-ratio: 1/1)": "min-content" },
		transform: "translate(-50%, -50%)",
	},
	line: { display: "block" },
	// Ends in darkness above the commands, so that nothing shines behind the text.
	scene: {
		position: "absolute",
		// The size of the text says what a unit is to whoever measures the picture.
		fontSize: "var(--unit)",
		top: "calc(var(--unit) * (var(--table-y) - var(--above)))",
		height: `calc(var(--unit) * (var(--above) + ${BELOW}))`,
		maskImage:
			"linear-gradient(to bottom, #000 calc(100% - 0.55em), transparent calc(100% - 0.33em))",
		pointerEvents: "none",
	},
	still: { left: "50%", width: "auto", maxWidth: "none", transform: "translateX(-50%)" },
	host: {
		insetInline: "calc(50% - 50vw)",
		backgroundColor: color.page,
		transitionProperty: "opacity",
		transitionDuration: "900ms",
		transitionTimingFunction: ease.out,
	},
	away: { opacity: 0 },
});
