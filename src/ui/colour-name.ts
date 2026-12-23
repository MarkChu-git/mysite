import { m } from "#/paraglide/messages.js";

/** Where each colour ends, in nanometres. */
const NAMES: readonly (readonly [number, () => string])[] = [
	[435, m.colour_violet],
	[485, m.colour_blue],
	[505, m.colour_cyan],
	[565, m.colour_green],
	[590, m.colour_yellow],
	[620, m.colour_orange],
];

/** What people call the colour of a wavelength. */
export const nameOf = (nm: number): string =>
	(NAMES.find(([end]) => nm < end)?.[1] ?? m.colour_red)();
