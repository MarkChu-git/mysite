import {
	act,
	furnish,
	isLit,
	LEAN,
	nearest,
	settle,
	thingAt,
	tick,
	TICKS_PER_SECOND,
	type Room,
	type RoomEvent,
	type START,
	type Thing,
} from "#/domain/clowder.ts";

import type { Renderer } from "../use-canvas.ts";
import { BELOW, emptyPicture, lampOf, paintRoom, type Picture } from "./room.ts";

interface Place {
	/** From the upper left corner of the canvas, in CSS pixels. */
	readonly x: number;
	readonly y: number;
}

/** A place in the room, in its own large pixels. */
interface Spot {
	readonly x: number;
	/** Above the middle of the floor. */
	readonly height: number;
}

export interface ClowderOptions {
	/** How large the canvas is, and how large one pixel of the drawing. */
	readonly measure: () => {
		readonly width: number;
		readonly height: number;
		readonly pixel: number;
		readonly start: keyof typeof START;
	};
	/** The colour of the light, in nanometres. */
	readonly nm: () => number;
	/** The light has been sent to a new place, from 0 at the left to 1 at the right. */
	readonly onLight: (part: number) => void;
}

export interface ClowderRenderer extends Renderer {
	readonly act: (event: RoomEvent) => void;
	/** Throws a piece of the light to the cats. */
	readonly throwBall: () => void;
	readonly strokeClosest: () => void;
	/** Draws again when the light has another colour. */
	readonly refresh: () => void;
	readonly spotAt: (place: Place) => Spot;
	readonly thingAt: (spot: Spot) => Thing | undefined;
	readonly isLit: (spot: Spot) => boolean;
}

const MOMENT_MS = 1600;
const TICK_MS = 1000 / TICKS_PER_SECOND;

export const createClowder = (
	canvas: HTMLCanvasElement,
	options: ClowderOptions,
): ClowderRenderer => {
	const context = canvas.getContext("2d");
	if (!context) {
		throw new Error("There is nothing to draw on");
	}
	canvas.style.imageRendering = "pixelated";
	let picture: Picture = emptyPicture(1, 1);
	let room: Room | undefined;
	let known = -1;
	let request = 0;
	let isPlaying = false;
	// To ask in every frame would have the browser work out the page in every frame.
	let size = options.measure();

	/** The room fits the canvas. In another width, everybody takes a new place. */
	const enter = (): Room => {
		const { width, height, pixel, start } = size;
		const [across, down] = [
			Math.max(1, Math.ceil(width / pixel)),
			Math.max(1, Math.ceil(height / pixel)),
		];
		if (picture.width !== across || picture.height !== down) {
			picture = emptyPicture(across, down);
			canvas.width = across;
			canvas.height = down;
			// Whole pixels of the drawing, from the lower left corner, whatever is left over.
			canvas.style.inset = "auto auto 0 0";
			canvas.style.width = `${across * pixel}px`;
			canvas.style.height = `${down * pixel}px`;
		}
		if (room?.width !== width / pixel) {
			room = furnish(width / pixel, start);
		}
		return room;
	};

	const paint = () => {
		const now = enter();
		paintRoom(picture, now, { floor: picture.height - BELOW, light: lampOf(options.nm()) });
		context.putImageData(new ImageData(picture.data, picture.width, picture.height), 0, 0);
		if (now.light.part !== known) {
			known = now.light.part;
			options.onLight(known);
		}
	};
	const still = () => {
		room = settle(enter());
		paint();
	};

	/** How long a heart stays for a visitor who wants to see no movement. */
	let later: ReturnType<typeof setTimeout> | undefined;
	const show = (event: RoomEvent) => {
		clearTimeout(later);
		const isMoment =
			event.type === "stroke" ||
			event.type === "call" ||
			(event.type === "hand" && room?.hand?.holds === undefined);
		if (isMoment) {
			paint();
			later = setTimeout(still, MOMENT_MS);
		} else {
			still();
		}
	};

	const happen = (event: RoomEvent) => {
		room = act(enter(), event);
		if (!isPlaying) {
			show(event);
		}
	};

	let last = 0;
	const loop = (time: number) => {
		request = requestAnimationFrame(loop);
		// After a pause, the room goes on from where it was.
		const due = Math.min(6, Math.floor((time - last) / TICK_MS));
		if (due <= 0) {
			return;
		}
		last = time - last > TICK_MS * 6 ? time : last + due * TICK_MS;
		let now = enter();
		for (let count = 0; count < due; count += 1) {
			now = tick(now);
		}
		room = now;
		paint();
	};

	paint();
	return {
		play: () => {
			clearTimeout(later);
			if (!isPlaying) {
				isPlaying = true;
				request = requestAnimationFrame(loop);
			}
		},
		pause: () => {
			isPlaying = false;
			cancelAnimationFrame(request);
		},
		still,
		resize: () => {
			size = options.measure();
		},
		refresh: () => {
			if (!isPlaying) {
				paint();
			}
		},
		act: happen,
		throwBall: () => {
			happen({ type: "ball", x: enter().light.x + LEAN });
		},
		strokeClosest: () => {
			const { cats, light } = enter();
			const coat = nearest(cats, light.x + LEAN);
			if (coat) {
				happen({ type: "stroke", coat });
			}
		},
		spotAt: ({ x, y }) => ({
			x: x / size.pixel,
			height: picture.height - BELOW - (y - canvas.offsetTop) / size.pixel,
		}),
		thingAt: (spot) => thingAt(enter(), spot),
		isLit: (spot) => isLit(enter(), spot),
		dispose: () => {
			clearTimeout(later);
			cancelAnimationFrame(request);
		},
	};
};
