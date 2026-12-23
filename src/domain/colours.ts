/** Where each colour that people have a name for ends, in nanometres. After these comes red. */
const ENDS = [
	["violet", 435],
	["blue", 485],
	["cyan", 505],
	["green", 565],
	["yellow", 590],
	["orange", 620],
] as const;

export type Colour = (typeof ENDS)[number][0] | "red";

export const COLOURS: readonly Colour[] = [...ENDS.map(([name]) => name), "red"];

/** What people call the colour of a wavelength. */
export const colourOf = (nm: number): Colour => ENDS.find(([, end]) => nm < end)?.[0] ?? "red";

/** Draws the light of one visitor by lot. `chance` goes from 0 up to, but not including, 1. */
export const drawLight = (
	counts: readonly { readonly nm: number; readonly count: number }[],
	chance: number,
): number | undefined => {
	let left = chance * counts.reduce((sum, { count }) => sum + count, 0);
	return counts.find(({ count }) => (left -= count) < 0)?.nm;
};
