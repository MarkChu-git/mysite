/**
 * Fetches a year of public contributions from GitHub and replaces `data/contributions.json`.
 *
 * Data that does not add up, or an answer that is not one, leaves the old file as it is and ends
 * with an error. Needs GITHUB_TOKEN, which may be the one that a workflow gets.
 */
import { readFile, writeFile } from "node:fs/promises";

import { validate, type Contributions } from "../src/domain/contributions.ts";

const LOGIN = "MarkChu-git";
const FILE = new URL("../data/contributions.json", import.meta.url);

const QUERY = `query ($login: String!) {
	user(login: $login) {
		contributionsCollection {
			contributionCalendar {
				totalContributions
				weeks { contributionDays { date contributionCount } }
			}
		}
	}
}`;

interface Answer {
	readonly data?: {
		readonly user: {
			readonly contributionsCollection: {
				readonly contributionCalendar: {
					readonly totalContributions: number;
					readonly weeks: readonly {
						readonly contributionDays: readonly {
							readonly date: string;
							readonly contributionCount: number;
						}[];
					}[];
				};
			};
		} | null;
	};
	readonly errors?: readonly { readonly message: string }[];
}

/** Turns GitHub's answer into our data, or throws. */
export const parse = ({ data, errors }: Answer): Contributions => {
	const calendar = data?.user?.contributionsCollection.contributionCalendar;
	if (!calendar) {
		throw new Error(
			errors?.map(({ message }) => message).join("; ") ?? "GitHub knows no such user",
		);
	}
	const days = calendar.weeks.flatMap(({ contributionDays }) => contributionDays);
	const [first] = days;
	if (!first) {
		throw new Error("GitHub sent no days");
	}
	return validate({
		from: first.date,
		total: calendar.totalContributions,
		days: days.map(({ contributionCount }) => contributionCount),
	});
};

export const sync = async (
	token: string,
	file: URL | string = FILE,
	request: (url: string, init: RequestInit) => Promise<Response> = fetch,
): Promise<"changed" | "same"> => {
	const response = await request("https://api.github.com/graphql", {
		method: "POST",
		headers: { authorization: `bearer ${token}`, "user-agent": "homepage-sync" },
		body: JSON.stringify({ query: QUERY, variables: { login: LOGIN } }),
		signal: AbortSignal.timeout(20_000),
	});
	if (!response.ok) {
		throw new Error(`GitHub answered ${response.status}`);
	}
	const answer: Answer = await response.json();
	const text = `${JSON.stringify(parse(answer))}
`;
	const old = await readFile(file, "utf8");
	if (text.trim() === old.trim()) {
		return "same";
	}
	await writeFile(file, text);
	return "changed";
};

if (process.argv[1] === import.meta.filename) {
	const token = process.env["GITHUB_TOKEN"];
	if (token === undefined || token === "") {
		console.error("GITHUB_TOKEN is not set");
		process.exit(2);
	}
	console.log(await sync(token));
}
