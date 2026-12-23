import { createContext } from "react";

import type { RoomEvent, Thing } from "#/domain/clowder.ts";
import type { ClowderRenderer } from "#/scene/cats/renderer.ts";

import { playSound } from "./player.ts";

/** Lets the words of the page do something to the cats. */
export const ToCats = createContext<((event: RoomEvent) => void) | undefined>(undefined);

/** A finger that stays on a cat for this long picks it up. Before that it may want to scroll. */
const HOLD_MS = 220;
/** A hand that moves this far has not just touched. */
const SLIP = 5;

/** What a press may still become. */
interface Press {
	readonly id: number;
	readonly x: number;
	readonly y: number;
	readonly thing?: Thing | undefined;
	readonly isTouch: boolean;
	timer?: ReturnType<typeof setTimeout>;
	does?: "carry" | "light" | "stroke";
}

const sendLight = (view: ClowderRenderer, { clientX }: PointerEvent) => {
	view.act({ type: "light", to: clientX / innerWidth });
};
/** Words and controls keep what they do. */
const isText = ({ target }: Event) =>
	target instanceof Element && target.closest("a, button, input, [popover]") !== null;

/** Follows a hand over the room: it strokes, teases, carries, and moves the light. */
export const watch = (
	section: HTMLElement,
	host: HTMLElement,
	cats: () => ClowderRenderer | null,
) => {
	const listening = new AbortController();
	const { signal } = listening;
	let press: Press | undefined;

	const spotOf = (view: ClowderRenderer, { clientX, clientY }: PointerEvent) => {
		const { left, top } = host.getBoundingClientRect();
		return view.spotAt({ x: clientX - left, y: clientY - top });
	};
	const follow = (view: ClowderRenderer, event: PointerEvent) => {
		view.act({ type: "hand", ...spotOf(view, event) });
	};
	const carry = (view: ClowderRenderer, now: Press) => {
		if (now.thing !== undefined) {
			now.does = "carry";
			section.style.cursor = "grabbing";
			section.setPointerCapture(now.id);
			view.act({ type: "grab", thing: now.thing });
		}
	};
	const end = () => {
		clearTimeout(press?.timer);
		press = undefined;
		section.style.cursor = "";
	};

	section.addEventListener(
		"pointerdown",
		(event) => {
			const view = cats();
			if (!view || isText(event) || event.button !== 0) {
				return;
			}
			const spot = spotOf(view, event);
			const thing = view.thingAt(spot);
			// Above the floor there is only text, which can be selected as anywhere else.
			if (thing === undefined && spot.height > 22) {
				return;
			}
			const isTouch = event.pointerType !== "mouse";
			const now: Press = {
				id: event.pointerId,
				x: event.clientX,
				y: event.clientY,
				thing,
				isTouch,
			};
			press = now;
			follow(view, event);
			if (isTouch) {
				now.timer = setTimeout(() => {
					carry(view, now);
				}, HOLD_MS);
			}
		},
		{ signal },
	);
	section.addEventListener(
		"pointermove",
		(event) => {
			const view = cats();
			if (!view) {
				return;
			}
			if (!press) {
				follow(view, event);
				const spot = spotOf(view, event);
				const isFree = !isText(event);
				section.style.cursor =
					isFree && view.thingAt(spot) !== undefined
						? "grab"
						: isFree && view.isLit(spot)
							? "pointer"
							: "";
				return;
			}
			if (event.pointerId !== press.id) {
				return;
			}
			if (!press.does && Math.hypot(event.clientX - press.x, event.clientY - press.y) > SLIP) {
				clearTimeout(press.timer);
				if (press.thing === undefined) {
					press.does = "light";
				} else if (press.isTouch) {
					press.does = "stroke";
				} else {
					carry(view, press);
				}
			}
			if (press.does === "light") {
				sendLight(view, event);
			} else {
				follow(view, event);
			}
		},
		{ passive: true, signal },
	);
	section.addEventListener(
		"pointerup",
		(event) => {
			const view = cats();
			if (!view || event.pointerId !== press?.id) {
				return;
			}
			const { thing, does, isTouch } = press;
			end();
			if (does === "carry") {
				view.act({ type: "drop" });
				playSound("toggle");
			} else if (does === undefined && thing === undefined) {
				const spot = spotOf(view, event);
				if (view.isLit(spot)) {
					view.act({ type: "ball", x: spot.x });
				} else {
					sendLight(view, event);
				}
				playSound("select");
			} else if (does === undefined && thing !== undefined && thing !== "box") {
				view.act({ type: "stroke", coat: thing });
				playSound("tap");
			}
			if (isTouch) {
				view.act({ type: "away" });
			}
		},
		{ signal },
	);
	const leave = () => {
		end();
		cats()?.act({ type: "away" });
	};
	section.addEventListener("pointercancel", leave, { signal });
	section.addEventListener("pointerleave", leave, { signal });
	// While something is carried, the page does not scroll and its text is not selected.
	section.addEventListener(
		"touchmove",
		(event) => {
			if (press?.does === "carry") {
				event.preventDefault();
			}
		},
		{ passive: false, signal },
	);
	const refuse = (event: Event) => {
		if (press) {
			event.preventDefault();
		}
	};
	section.addEventListener("selectstart", refuse, { signal });
	section.addEventListener("contextmenu", refuse, { signal });
	return () => {
		end();
		listening.abort();
	};
};
