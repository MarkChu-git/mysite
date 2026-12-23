/** The mark of the site: a flower of light, which turns its head to where the light is. */

export interface Dot {
	/** Its place from the middle of the flower, which is 1 wide on each side. */
	readonly x: number;
	readonly y: number;
	/** How far it stands out: 1 in the middle, 0 at the edge. The middle moves most when it turns. */
	readonly height: number;
	/** Its radius. */
	readonly size: number;
}

/** Each new seed of a flower grows this much further around, so that no two are in line. */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** A heliotrope has five petals, and this is how far they come out of the round. */
export const PETALS = 5;
const DEPTH = 0.42;

export const blossom = (count: number): readonly Dot[] =>
	Array.from({ length: count }, (_, index) => {
		const reach = Math.sqrt((index + 0.5) / count);
		const angle = index * GOLDEN_ANGLE;
		// Round at its end, with a narrow gap to the next one.
		const petal = 1 - DEPTH * reach ** 3 * (1 - Math.abs(Math.cos((angle * PETALS) / 2))) ** 2;
		return {
			x: reach * petal * Math.cos(angle),
			y: reach * petal * Math.sin(angle),
			height: 1 - reach ** 2,
			size: (0.45 + 0.55 * reach) / Math.sqrt(count),
		};
	});
