import { useEffect, useEffectEvent, useRef, useState, type RefObject } from "react";

import { FIRST, isMoving, isWanted, next, type CanvasEvent } from "./lifecycle.ts";

export interface Renderer {
	readonly play: () => void;
	readonly pause: () => void;
	/** Draws the picture once, at rest. */
	readonly still: () => void;
	/** The canvas has another size. Whoever asks for it in every frame does not need this. */
	readonly resize?: () => void;
	readonly dispose: () => void;
}

export interface Running<R extends Renderer> {
	readonly isLive: boolean;
	/** Graphics do not work here, so a still picture has to do. */
	readonly isStill: boolean;
	readonly renderer: RefObject<R | null>;
}

interface Options<R extends Renderer> {
	/** Loads the graphics code and starts it. It is not called before the canvas is near the screen. */
	readonly start: (canvas: HTMLCanvasElement, onLost: () => void) => Promise<R>;
	/** Whether it draws with WebGPU. A drawing in large pixels does not need it. */
	readonly needsGpu?: boolean;
}

/** Waits until the page has shown its text and has nothing urgent to do. */
const whenIdle = (run: () => void): (() => void) => {
	if ("requestIdleCallback" in globalThis) {
		const id = requestIdleCallback(run, { timeout: 1200 });
		return () => {
			cancelIdleCallback(id);
		};
	}
	const id = setTimeout(run, 200);
	return () => {
		clearTimeout(id);
	};
};

/**
 * Runs a renderer in a canvas inside `host`, and keeps to the machine in `lifecycle.ts`.
 *
 * Each run gets a canvas of its own, because a canvas cannot move from one graphics device to
 * another.
 */
export const useCanvas = <R extends Renderer>(
	host: RefObject<HTMLElement | null>,
	{ start, needsGpu = true }: Options<R>,
): Running<R> => {
	const [isLive, setIsLive] = useState(false);
	const [isStill, setIsStill] = useState(false);
	const renderer = useRef<R>(null);
	const begin = useEffectEvent(start);

	useEffect(() => {
		const element = host.current;
		if (!element) {
			return;
		}
		if (needsGpu && !("gpu" in navigator)) {
			setIsStill(true);
			return;
		}
		let machine = FIRST;
		let cancelIdle: (() => void) | undefined;
		const canvas = document.createElement("canvas");
		canvas.ariaHidden = "true";
		// Hidden until it is drawn: a renderer may give it another place, which would count as a jump.
		canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;visibility:hidden";
		element.appendChild(canvas);

		const release = () => {
			renderer.current?.dispose();
			renderer.current = null;
		};

		const send = (event: CanvasEvent) => {
			machine = next(machine, event);
			setIsLive(machine.phase === "live");
			setIsStill(machine.phase === "failed");
			if (!isWanted(machine)) {
				release();
			} else if (isMoving(machine)) {
				renderer.current?.play();
			} else {
				renderer.current?.pause();
				if (machine.calm && machine.onScreen) {
					renderer.current?.still();
				}
			}
		};

		const load = async () => {
			send({ type: "start" });
			try {
				// A browser can know WebGPU and have nothing to run it on. Then the rest stays unloaded.
				if (needsGpu && (await navigator.gpu.requestAdapter()) === null) {
					throw new Error("No graphics adapter");
				}
				const made = await begin(canvas, () => {
					send({ type: "lost" });
				});
				if (!isWanted(machine)) {
					made.dispose();
					return;
				}
				renderer.current = made;
				canvas.style.visibility = "visible";
				send({ type: "started" });
			} catch {
				// No device, or a driver that refuses the shaders. The still picture stays.
				send({ type: "failed" });
			}
		};

		const screen = new IntersectionObserver(
			(entries) => {
				// The last one is what is true now.
				const entry = entries.at(-1);
				const on = entry?.isIntersecting ?? false;
				if (on && machine.phase === "waiting") {
					cancelIdle ??= whenIdle(() => void load());
				}
				send({ type: "screen", on });
			},
			{ rootMargin: "25%" },
		);
		// A picture at rest has no next frame in which it would notice its new size.
		const size = new ResizeObserver(() => {
			renderer.current?.resize?.();
			if (machine.calm && machine.onScreen) {
				renderer.current?.still();
			}
		});
		const onPage = () => {
			send({ type: "page", shown: document.visibilityState === "visible" });
		};
		const motion = matchMedia("(prefers-reduced-motion: reduce)");
		const onMotion = () => {
			send({ type: "motion", calm: motion.matches });
		};

		onPage();
		onMotion();
		screen.observe(element);
		size.observe(element);
		document.addEventListener("visibilitychange", onPage);
		motion.addEventListener("change", onMotion);
		// oxlint-disable-next-line consistent-return -- nothing was started above, so nothing to undo
		return () => {
			cancelIdle?.();
			screen.disconnect();
			size.disconnect();
			document.removeEventListener("visibilitychange", onPage);
			motion.removeEventListener("change", onMotion);
			send({ type: "leave" });
			canvas.remove();
		};
	}, [host, needsGpu]);

	return { isLive, isStill, renderer };
};
