const LINES = 9;
const SHORTEST = 0.42;

/**
 * How long each line on a drawn page is, from 0 to 1. The title decides, so that a post always has
 * the same page and two posts hardly ever do. The last line is short, as the end of a text is.
 */
export const linesOf = (title: string): readonly number[] => {
	let seed = 7;
	for (const byte of new TextEncoder().encode(title)) {
		seed = (seed * 31 + byte) % 65_521;
	}
	return Array.from({ length: LINES }, (_, line) => {
		seed = (seed * 75 + 74) % 65_537;
		const share = seed / 65_537;
		return line === LINES - 1 ? SHORTEST * (0.4 + share / 2) : SHORTEST + share * (1 - SHORTEST);
	});
};
