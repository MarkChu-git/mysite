/** The three pieces of glass on the table, from left to right, in any order. */
export const GLASSES = ["prism", "reeds", "lens"] as const;

export type Glass = (typeof GLASSES)[number];
export type Order = readonly Glass[];

/** Moves a piece one or more places. Moving past either end changes nothing. */
export const move = (order: Order, glass: Glass, by: number): Order => {
	const from = order.indexOf(glass);
	const to = from + by;
	return by === 0 || to < 0 || to >= order.length
		? order
		: order.toSpliced(from, 1).toSpliced(to, 0, glass);
};

/** Where a piece goes when it is only touched: one place on, and from the last place one back. */
export const nudge = (order: Order, glass: Glass): Order =>
	move(order, glass, order.indexOf(glass) === order.length - 1 ? -1 : 1);
