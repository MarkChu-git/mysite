import { Schema } from "effect";

import { dateAt, trim, validate, type Contributions } from "#/domain/contributions.ts";

const Count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));

/** The years in which there was something, newest first. */
export const Years = Schema.Struct({
	data: Schema.Struct({
		user: Schema.Struct({
			contributionsCollection: Schema.Struct({ contributionYears: Schema.Array(Schema.Int) }),
		}),
	}),
});

const Year = Schema.Struct({
	contributionCalendar: Schema.Struct({
		totalContributions: Count,
		weeks: Schema.Array(
			Schema.Struct({
				contributionDays: Schema.Array(
					Schema.Struct({ date: Schema.String, contributionCount: Count }),
				),
			}),
		),
	}),
});
export const Calendars = Schema.Struct({
	data: Schema.Struct({ user: Schema.Record(Schema.String, Year) }),
});

export const YEARS = `query ($login: String!) {
	user(login: $login) { contributionsCollection { contributionYears } }
}`;

/** GitHub answers for one year at most, so this asks for each under a name of its own. */
export const calendarsOf = (years: readonly number[], now: string): string => {
	const parts = years.map((year) => {
		const end = `${year}-12-31T23:59:59Z`;
		return `y${year}: contributionsCollection(from: "${year}-01-01T00:00:00Z", to: "${end < now ? end : now}") {
		contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
	}`;
	});
	return `query ($login: String!) {
	user(login: $login) { ${parts.join("\n\t")} }
}`;
};

/** Puts the years together, from the first day with something on it. Throws if they do not add up. */
export const join = ({ data }: typeof Calendars.Type): Contributions => {
	const calendars = Object.values(data.user).map((year) => year.contributionCalendar);
	const counts = new Map(
		calendars.flatMap(({ weeks }) =>
			weeks.flatMap(({ contributionDays }) =>
				contributionDays.map(({ date, contributionCount }) => [date, contributionCount] as const),
			),
		),
	);
	const dates = [...counts.keys()].toSorted();
	const [from] = dates;
	if (from === undefined) {
		throw new Error("GitHub sent no days");
	}
	const last = dates.at(-1) ?? from;
	// A year without anything is not in the answer, and its days are empty here.
	const length = (Date.parse(last) - Date.parse(from)) / 86_400_000 + 1;
	return trim(
		validate({
			from,
			total: calendars.reduce((sum, { totalContributions }) => sum + totalContributions, 0),
			days: Array.from({ length }, (_, index) => counts.get(dateAt(from, index)) ?? 0),
		}),
	);
};
