import * as stylex from "@stylexjs/stylex";
import { useSyncExternalStore } from "react";

import { m } from "#/paraglide/messages.js";

import { quietControl } from "./controls.ts";

/** Sound is off until a visitor turns it on, and its code is loaded only then. */
type Cuelume = typeof import("cuelume");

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

const toggle = async () => {
	if (player) {
		setPlayer(undefined);
		return;
	}
	const cuelume = await import("cuelume");
	setPlayer(cuelume);
	playGlass();
};

export const SoundToggle = () => {
	const isOn = useSyncExternalStore(
		subscribe,
		() => player !== undefined,
		() => false,
	);
	return (
		<button type="button" onClick={() => void toggle()} {...stylex.props(quietControl.link)}>
			{isOn ? m.sound_on() : m.sound_off()}
		</button>
	);
};
