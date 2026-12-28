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
	/** The line it is on. Every year has one, and the first year is 0. */
	readonly row: number;
	/** The day of the year, from 0. The place of 29 February is always there. */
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

/** Every line is as long as a leap year, so that a date has the same place in all of them. */
export const YEAR_DAYS = 366;
const LEAP_YEAR = 2000;

const dayOfYear = (date: string): number =>
	(Date.parse(`${LEAP_YEAR}${date.slice(4)}`) - Date.UTC(LEAP_YEAR, 0, 1)) / DAY_MS;

const yearOf = (date: string): number => Number(date.slice(0, 4));

/** Every year from the first day to the last. */
export const yearsOf = ({ from, days }: Contributions): readonly number[] => {
	const first = yearOf(from);
	const last = yearOf(dateAt(from, Math.max(0, days.length - 1)));
	return Array.from({ length: last - first + 1 }, (_, index) => first + index);
};

/** The first day of each month, and its place on a line. */
export const MONTHS: readonly { readonly date: string; readonly day: number }[] = Array.from(
	{ length: 12 },
	(_, month) => {
		const date = `${LEAP_YEAR}-${String(month + 1).padStart(2, "0")}-01`;
		return { date, day: dayOfYear(date) };
	},
);

/** Stacks a day's grains outwards from the middle of its line, so that a year reads as a waveform. */
export const layout = ({ from, days }: Contributions): readonly Grain[] =>
	days.flatMap((count, index) => {
		const date = dateAt(from, index);
		const row = yearOf(date) - yearOf(from);
		const day = dayOfYear(date);
		return Array.from({ length: count }, (_, place) => ({
			row,
			day,
			offset: place % 2 === 1 ? (place + 1) / 2 : 0 - place / 2,
		}));
	});

/** A day with something on it, and its place among the lines. */
export interface Day {
	readonly date: string;
	readonly count: number;
	readonly row: number;
	readonly day: number;
}

export const activeDays = ({ from, days }: Contributions): readonly Day[] =>
	days.flatMap((count, index) => {
		const date = dateAt(from, index);
		return count > 0
			? [{ date, count, row: yearOf(date) - yearOf(from), day: dayOfYear(date) }]
			: [];
	});

/** Which of the days on a line is closest to a place on it. A finger is not exact. */
export const closestDay = (
	days: readonly Day[],
	{ row, day }: { readonly row: number; readonly day: number },
): number | undefined => {
	const lines = days.map((one) => one.row);
	const line = Math.min(Math.max(row, lines[0] ?? 0), lines.at(-1) ?? 0);
	let closest: number | undefined;
	for (const [index, one] of days.entries()) {
		const known = closest === undefined ? Infinity : Math.abs((days[closest]?.day ?? 0) - day);
		closest = one.row === line && Math.abs(one.day - day) < known ? index : closest;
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
