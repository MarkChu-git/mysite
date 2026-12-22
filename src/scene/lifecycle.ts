/**
 * The life of a canvas, as a pure state machine.
 *
 * Starting the graphics takes time, and meanwhile the page can go away, the canvas can leave the
 * screen or the graphics device can be lost. The components keep to this machine and
 * `formal/canvas.tla.ts` checks every order in which these things can happen.
 */

export type Phase = "waiting" | "starting" | "live" | "failed" | "gone";

export interface Canvas {
	readonly phase: Phase;
	readonly onScreen: boolean;
	readonly pageShown: boolean;
	/** The visitor asked for less motion. */
	readonly calm: boolean;
}

export type CanvasEvent =
	| { readonly type: "start" }
	| { readonly type: "started" }
	| { readonly type: "failed" }
	| { readonly type: "lost" }
	| { readonly type: "leave" }
	| { readonly type: "screen"; readonly on: boolean }
	| { readonly type: "page"; readonly shown: boolean }
	| { readonly type: "motion"; readonly calm: boolean };

export const FIRST: Canvas = { phase: "waiting", onScreen: false, pageShown: true, calm: false };

const PHASES: Readonly<
	Record<"start" | "started" | "failed" | "lost" | "leave", Partial<Record<Phase, Phase>>>
> = {
	start: { waiting: "starting" },
	started: { starting: "live" },
	failed: { starting: "failed", live: "failed" },
	lost: { starting: "failed", live: "failed" },
	leave: { waiting: "gone", starting: "gone", live: "gone", failed: "gone" },
};

export const next = (canvas: Canvas, event: CanvasEvent): Canvas => {
	switch (event.type) {
		case "screen": {
			return { ...canvas, onScreen: event.on };
		}
		case "page": {
			return { ...canvas, pageShown: event.shown };
		}
		case "motion": {
			return { ...canvas, calm: event.calm };
		}
		default: {
			return { ...canvas, phase: PHASES[event.type][canvas.phase] ?? canvas.phase };
		}
	}
};

/** Whether the frame loop runs. */
export const isMoving = ({ phase, onScreen, pageShown, calm }: Canvas): boolean =>
	phase === "live" && onScreen && pageShown && !calm;

/** Whether graphics resources that arrive now have an owner. If not, they must be released at once. */
export const isWanted = ({ phase }: Canvas): boolean => phase === "starting" || phase === "live";

/** Whether the still picture is what visitors see. */
export const showsStill = ({ phase }: Canvas): boolean => phase !== "live";
