import * as stylex from "@stylexjs/stylex";
import { useAtom } from "@tanstack/react-store";
import {
	useCallback,
	useEffect,
	useId,
	useMemo,
	useRef,
	type KeyboardEvent,
	type ReactNode,
} from "react";

import { pickAtom } from "#/client/pick.ts";
import { START, type RoomEvent } from "#/domain/clowder.ts";
import { m } from "#/paraglide/messages.js";
import type { ClowderRenderer } from "#/scene/cats/renderer.ts";
import { useCanvas } from "#/scene/use-canvas.ts";

import { ToCats, watch } from "./hand.ts";
import { playSound } from "./player.ts";
import { color } from "./tokens.stylex.ts";
import { page, type } from "./type.ts";

const NARROW = "(max-width: 759px)";
/**
 * The first screen: a room with one patch of light, five cats who want to lie in it, and the words
 * of the page above them.
 */
export const Clowder = ({ children }: { readonly children: ReactNode }) => {
	const section = useRef<HTMLElement>(null);
	const host = useRef<HTMLDivElement>(null);
	const range = useRef<HTMLInputElement>(null);
	const keys = useId();
	const [pick] = useAtom(pickAtom);

	const start = useCallback(async (canvas: HTMLCanvasElement) => {
		const { createClowder } = await import("#/scene/cats/renderer.ts");
		const element = canvas.parentElement;
		if (!element) {
			throw new Error("The canvas has left the page");
		}
		const isNarrow = matchMedia(NARROW);
		return createClowder(canvas, {
			measure: () => ({
				width: element.clientWidth,
				height: element.clientHeight,
				pixel: Number.parseFloat(getComputedStyle(element).getPropertyValue("--pixel")),
				start: isNarrow.matches ? "narrow" : "wide",
			}),
			nm: () => pickAtom.get(),
			onLight: (part) => {
				if (range.current) {
					range.current.value = String(Math.round(part * 100));
				}
			},
		});
	}, []);
	const { isLive, renderer } = useCanvas<ClowderRenderer>(host, { start, needsGpu: false });

	useEffect(() => {
		renderer.current?.refresh();
		// oxlint-disable-next-line react/exhaustive-effect-dependencies -- a new colour is the reason to draw
	}, [pick, renderer]);

	useEffect(
		() =>
			section.current && host.current
				? watch(section.current, host.current, () => renderer.current)
				: undefined,
		[renderer],
	);

	const send = useMemo(
		() => (event: RoomEvent) => {
			renderer.current?.act(event);
		},
		[renderer],
	);
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key === "Enter") {
			renderer.current?.throwBall();
			playSound("select");
		} else if (event.key === " ") {
			event.preventDefault();
			renderer.current?.strokeClosest();
			playSound("tap");
		}
	};

	return (
		<ToCats value={send}>
			<section ref={section} data-first="" {...stylex.props(styles.section)}>
				<div {...stylex.props(page.column, styles.words)}>{children}</div>
				<input
					ref={range}
					type="range"
					min={0}
					max={100}
					step={5}
					defaultValue={START.wide.part * 100}
					aria-label={m.cats_light()}
					aria-describedby={keys}
					onChange={({ currentTarget }) => {
						send({ type: "light", to: Number(currentTarget.value) / 100 });
					}}
					onKeyDown={onKeyDown}
					{...stylex.props(styles.floor)}
				/>
				<p id={keys} {...stylex.props(type.hidden)}>
					{m.cats_keys()}
				</p>
				<picture>
					<source media={NARROW} srcSet="/cats/narrow.png" width={240} height={80} />
					<img
						alt=""
						src="/cats/wide.png"
						width={288}
						height={80}
						{...stylex.props(styles.still, isLive && styles.away)}
					/>
				</picture>
				<div ref={host} {...stylex.props(styles.host)} />
			</section>
		</ToCats>
	);
};

const WIDE = "@media (min-width: 760px)";

const styles = stylex.create({
	section: {
		position: "relative",
		isolation: "isolate",
		display: "grid",
		overflowX: "clip",
		// The colours of the small spectrum blend with this.
		backgroundColor: color.page,
		minHeight: "calc(100svh - 4rem)",
		// The cats need this much of the room for themselves.
		paddingBlockEnd: "calc(var(--pixel) * 62)",
		// Up and down still scrolls the page.
		touchAction: "pan-y",
	},
	words: { display: "grid", alignContent: "center" },
	// The hand takes the light and the cats themselves. This is for the keyboard.
	floor: {
		position: "absolute",
		insetInline: "0.75rem",
		bottom: "0.5rem",
		height: "calc(var(--pixel) * 46)",
		appearance: "none",
		borderRadius: 16,
		opacity: { default: 0, ":focus-visible": 1 },
		pointerEvents: "none",
		"::-webkit-slider-thumb": { appearance: "none", width: 1, height: 1, opacity: 0 },
		"::-moz-range-thumb": { opacity: 0 },
		outlineColor: { default: null, ":focus-visible": color.text },
	},
	/* The room as it is before anything in it can move, and without scripts. Its light is in the same
	   place as in the one that moves. */
	still: {
		position: "absolute",
		zIndex: 1,
		bottom: 0,
		// In step with the pattern of the floor that takes its place.
		left: {
			default: "round(50%, var(--pixel) * 4)",
			[WIDE]: "round(66%, var(--pixel) * 4)",
		},
		width: "auto",
		height: "calc(var(--pixel) * 80)",
		maxWidth: "none",
		transform: "translateX(-50%)",
		imageRendering: "pixelated",
		pointerEvents: "none",
	},
	away: { visibility: "hidden" },
	host: {
		position: "absolute",
		zIndex: 1,
		inset: 0,
		pointerEvents: "none",
	},
});
