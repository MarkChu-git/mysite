import { colourOf, type Colour } from "#/domain/colours.ts";
import { m } from "#/paraglide/messages.js";

const NAMES: Readonly<Record<Colour, () => string>> = {
	violet: m.colour_violet,
	blue: m.colour_blue,
	cyan: m.colour_cyan,
	green: m.colour_green,
	yellow: m.colour_yellow,
	orange: m.colour_orange,
	red: m.colour_red,
};

/** What people call the colour of a wavelength. */
export const nameOf = (nm: number): string => NAMES[colourOf(nm)]();
