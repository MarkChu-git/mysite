/** A year of public contributions, one grain of light for each. */

export interface Contributions {
	/** The first day, as an ISO date. */
	readonly from: string;
	readonly total: number;
	/** One number per day, starting with `from`. */
	readonly days: readonly number[];
}

export interface Summary {
	readonly total: number;
	readonly activeDays: number;
	readonly busiest: { readonly date: string; readonly count: number };
	readonly from: string;
	readonly to: string;
}

export interface Grain {
	/** Index of the day, from 0. */
	readonly day: number;
	/** Whole steps from the middle line: 0, 1, -1, 2, -2 and so on. */
	readonly offset: number;
}

const DAY_MS = 86_400_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/u;

export const dateAt = (from: string, day: number): string =>
	new Date(Date.parse(from) + day * DAY_MS).toISOString().slice(0, 10);

/** Stops data that disagrees with itself from replacing good data. */
export const validate = (data: Contributions): Contributions => {
	if (!ISO_DATE.test(data.from) || Number.isNaN(Date.parse(data.from))) {
		throw new Error(`Not a date: ${data.from}`);
	}
	if (data.days.length < 365 || data.days.length > 372) {
		throw new Error(`Expected about a year of days, got ${data.days.length}`);
	}
	if (data.days.some((count) => !Number.isInteger(count) || count < 0)) {
		throw new Error("Every day needs a whole number of contributions");
	}
	const sum = data.days.reduce((a, b) => a + b, 0);
	if (sum !== data.total) {
		throw new Error(`The days add up to ${sum}, but the total says ${data.total}`);
	}
	return data;
};

export const summarise = ({ from, total, days }: Contributions): Summary => {
	let activeDays = 0;
	let busiest = 0;
	for (const [day, count] of days.entries()) {
		activeDays += count > 0 ? 1 : 0;
		busiest = count > (days[busiest] ?? 0) ? day : busiest;
	}
	return {
		total,
		activeDays,
		busiest: { date: dateAt(from, busiest), count: days[busiest] ?? 0 },
		from,
		to: dateAt(from, days.length - 1),
	};
};

/** The first day of each month that starts within the data. */
export const monthStarts = ({
	from,
	days,
}: Contributions): readonly { readonly date: string; readonly day: number }[] =>
	days
		.map((_, day) => ({ date: dateAt(from, day), day }))
		.filter(({ date }) => date.endsWith("-01"));

/** Stacks a day's grains outwards from the middle line, so that a year reads as a waveform. */
export const layout = (days: readonly number[]): readonly Grain[] =>
	days.flatMap((count, day) =>
		Array.from({ length: count }, (_, index) => ({
			day,
			offset: index % 2 === 1 ? (index + 1) / 2 : 0 - index / 2,
		})),
	);

export interface Week {
	/** Its first day. */
	readonly date: string;
	readonly count: number;
}

/** The days in groups of seven, from the first one on. */
export const weeks = ({ from, days }: Contributions): readonly Week[] =>
	Array.from({ length: Math.ceil(days.length / 7) }, (_, index) => ({
		date: dateAt(from, index * 7),
		count: days.slice(index * 7, index * 7 + 7).reduce((sum, count) => sum + count, 0),
	}));
