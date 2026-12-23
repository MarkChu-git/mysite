import { Schema } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { Calendars, calendarsOf, join, Years, YEARS } from "#/server/github.ts";

const NOW = "2026-12-23T04:00:00.000Z";

const year = (total: number, ...weeks: readonly (readonly [string, number])[][]) => ({
	contributionCalendar: {
		totalContributions: total,
		weeks: weeks.map((days) => ({
			contributionDays: days.map(([date, contributionCount]) => ({ date, contributionCount })),
		})),
	},
});
const answer = (user: Record<string, ReturnType<typeof year>>) => ({ data: { user } });

describe("the question to GitHub", () => {
	it("GRAIN-08 asks for every year by itself, and for this one until now", () => {
		const query = calendarsOf([2026, 2025], NOW);
		expect(query).toContain(
			`y2026: contributionsCollection(from: "2026-01-01T00:00:00Z", to: "${NOW}")`,
		);
		expect(query).toContain(
			'y2025: contributionsCollection(from: "2025-01-01T00:00:00Z", to: "2025-12-31T23:59:59Z")',
		);
		expect(query.match(/contributionDays \{ date contributionCount \}/gu)).toHaveLength(2);
	});
});

describe("what GitHub may say", () => {
	const years = Schema.decodeUnknownSync(Years);
	const calendars = Schema.decodeUnknownSync(Calendars);
	const right = answer({ y2026: year(2, [["2026-01-01", 2]]) });

	it("GRAIN-08 is read as it is", () => {
		const collection = { contributionYears: [2026, 2025] };
		const said = { data: { user: { contributionsCollection: collection } } };
		expect(years(said)).toStrictEqual(said);
		expect(calendars(right)).toStrictEqual(right);
		expect(YEARS).toContain(
			"user(login: $login) { contributionsCollection { contributionYears } }",
		);
		expect(calendarsOf([2026], NOW)).toMatch(
			/^query \(\$login: String!\) \{\s+user\(login: \$login\) \{ y2026/u,
		);
	});

	it.each([
		["half a contribution", answer({ y2026: year(2, [["2026-01-01", 0.5]]) })],
		["less than nothing", answer({ y2026: year(-1, [["2026-01-01", 2]]) })],
		["an error and no data", { errors: [{ message: "Bad credentials" }] }],
		["half an answer", { data: { user: { contributionsCollection: {} } } }],
		["nobody", { data: { user: null } }],
	])("GRAIN-03 is refused when it is %s", (_case, said) => {
		expect(() => calendars(said)).toThrow(/Expected|Missing/u);
		expect(() => years(said)).toThrow(/Expected|Missing/u);
	});
});

describe("the answer from GitHub", () => {
	it("GRAIN-08 becomes one line of days, from the first with something on it", () => {
		expect(
			join(
				answer({
					y2026: year(5, [["2026-01-01", 2]], [["2026-01-02", 3]]),
					y2025: year(1, [
						["2025-12-29", 0],
						["2025-12-30", 1],
						["2025-12-31", 0],
					]),
				}),
			),
		).toStrictEqual({ from: "2025-12-30", total: 6, days: [1, 0, 2, 3] });
	});

	it("GRAIN-08 keeps the place of days that are missing", () => {
		const { days } = join(
			answer({ y2023: year(1, [["2023-12-31", 1]]), y2025: year(2, [["2025-01-01", 2]]) }),
		);
		expect(days).toStrictEqual([1, ...Array.from({ length: 366 }, () => 0), 2]);
	});

	it.each([
		["a total that does not add up", { y2026: year(3, [["2026-01-01", 2]]) }, "add up"],
		["no years", {}, "no days"],
		["a year without days", { y2026: year(0) }, "no days"],
	])("GRAIN-03 is refused with %s", (_case, user, why) => {
		expect(() => join(answer(user))).toThrow(why);
	});
});
