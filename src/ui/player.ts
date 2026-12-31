import type * as CuelumeModule from "cuelume";
import { useSyncExternalStore } from "react";

/** Sound is off until a visitor turns it on, and its code is loaded only then. */
type Cuelume = typeof CuelumeModule;

let player: Cuelume | undefined;
const listeners = new Set<() => void>();

const setPlayer = (next: Cuelume | undefined) => {
	player = next;
	for (const listener of listeners) {
		listener();
	}
};

const subscribe = (listener: () => void) => {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};

/** A small sound for something that a visitor has done, if they asked for sound. */
export const playSound = (sound: "tap" | "select" | "toggle"): void => {
	player?.play(sound);
};

export const toggleSound = async () => {
	if (player) {
		setPlayer(undefined);
		return;
	}
	const cuelume = await import("cuelume");
	setPlayer(cuelume);
	playSound("tap");
};

export const useSound = (): boolean =>
	useSyncExternalStore(
		subscribe,
		() => player !== undefined,
		() => false,
	);
