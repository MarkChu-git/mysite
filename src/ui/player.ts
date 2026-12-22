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

/** A piece of glass is set down. */
export const playGlass = (): void => {
	player?.play("tap");
};

export const toggleSound = async () => {
	if (player) {
		setPlayer(undefined);
		return;
	}
	const cuelume = await import("cuelume");
	setPlayer(cuelume);
	playGlass();
};

export const useSound = (): boolean =>
	useSyncExternalStore(
		subscribe,
		() => player !== undefined,
		() => false,
	);
