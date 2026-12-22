import * as stylex from "@stylexjs/stylex";

import { m } from "#/paraglide/messages.js";

import { quietControl } from "./controls.ts";
import { toggleSound, useSound } from "./player.ts";

export const SoundToggle = () => (
	<button type="button" onClick={() => void toggleSound()} {...stylex.props(quietControl.link)}>
		{useSound() ? m.sound_on() : m.sound_off()}
	</button>
);
