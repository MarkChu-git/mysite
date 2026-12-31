/** Everything I made in public, day by day, with one grain of light for each thing. */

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
	/** The day, counted from the first one that is shown. */
	readonly day: number;
	/** Whole steps from the middle of the line: 0, 1, -1, 2, -2 and so on. */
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
	if (data.days.length === 0) {
		throw new Error("There are no days");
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

/** Leaves out the days before the first one with something on it. */
export const trim = ({ from, total, days }: Contributions): Contributions => {
	const first = Math.max(
		0,
		days.findIndex((count) => count > 0),
	);
	return { from: dateAt(from, first), total, days: days.slice(first) };
};

/** How many days are shown at most. The line is always this long. */
export const SHOWN_DAYS = 365;

/**
 * The last days, always as many. Each new day pushes the oldest one out. A younger history has
 * empty days before it, so that today is always at the end of the line.
 */
export const latest = ({ from, days }: Contributions): Contributions => {
	const kept = days.slice(-SHOWN_DAYS);
	return {
		from: dateAt(from, days.length - SHOWN_DAYS),
		total: kept.reduce((sum, count) => sum + count, 0),
		days: [...Array.from({ length: SHOWN_DAYS - kept.length }, () => 0), ...kept],
	};
};

/** The first day of each month, and its place on the line. */
export const monthsOf = ({
	from,
	days,
}: Contributions): readonly { readonly date: string; readonly day: number }[] =>
	days.flatMap((_, day) => {
		const date = dateAt(from, day);
		return date.endsWith("-01") ? [{ date, day }] : [];
	});

/** Stacks a day's grains outwards from the middle of the line, so that a year reads as a waveform. */
export const layout = ({ days }: Contributions): readonly Grain[] =>
	days.flatMap((count, day) =>
		Array.from({ length: count }, (_, place) => ({
			day,
			offset: place % 2 === 1 ? (place + 1) / 2 : 0 - place / 2,
		})),
	);

/** A day with something on it, and its place on the line. */
export interface Day {
	readonly date: string;
	readonly count: number;
	readonly day: number;
}

export const activeDays = ({ from, days }: Contributions): readonly Day[] =>
	days.flatMap((count, day) => (count > 0 ? [{ date: dateAt(from, day), count, day }] : []));

/** Which of the days is closest to a place on the line. A finger is not exact. */
export const closestDay = (days: readonly Day[], place: number): number | undefined => {
	let closest: number | undefined;
	let known = Infinity;
	for (const [index, { day }] of days.entries()) {
		const distance = Math.abs(day - place);
		if (distance < known) {
			[closest, known] = [index, distance];
		}
	}
	return closest;
};

export interface Week {
	/** Its first day. */
	readonly date: string;
	readonly count: number;
}

const WEEKS = 53;

/** The last days in groups of seven: a year of them, or all if there are fewer. */
export const weeks = ({ from, days }: Contributions): readonly Week[] => {
	const start = Math.max(0, days.length - WEEKS * 7);
	return Array.from({ length: Math.ceil((days.length - start) / 7) }, (_, index) => {
		const first = start + index * 7;
		return {
			date: dateAt(from, first),
			count: days.slice(first, first + 7).reduce((sum, count) => sum + count, 0),
		};
	});
};
