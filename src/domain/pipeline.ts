/**
 * The glass pipeline: three commands, each used exactly once, applied from left to right.
 *
 * Everything here is pure and free of dependencies, so the page, the tests and the model checker
 * all run this same code.
 */

export const TOPICS = ["all", "ai", "infra", "web", "study"] as const;
export const SORT_KEYS = ["recent", "name"] as const;
export const COMMANDS = ["grep", "sort", "head"] as const;
export const HEAD_MIN = 1;
export const HEAD_MAX = 8;

export type Topic = (typeof TOPICS)[number];
export type SortKey = (typeof SORT_KEYS)[number];
export type Command = (typeof COMMANDS)[number];

export interface Item {
	readonly id: string;
	readonly topics: readonly Topic[];
	/** ISO date, so that comparing text compares time. */
	readonly updated: string;
}

export interface Pipeline {
	readonly order: readonly [Command, Command, Command];
	readonly grep: Topic;
	readonly sort: SortKey;
	readonly head: number;
}

export const DEFAULT_PIPELINE: Pipeline = {
	order: ["grep", "sort", "head"],
	grep: "all",
	sort: "recent",
	head: 4,
};

const byText = (a: string, b: string): number => {
	if (a === b) {
		return 0;
	}
	return a < b ? -1 : 1;
};

export const grep = <T extends Item>(items: readonly T[], topic: Topic): readonly T[] =>
	topic === "all" ? items : items.filter((item) => item.topics.includes(topic));

export const sort = <T extends Item>(items: readonly T[], key: SortKey): readonly T[] =>
	items.toSorted((a, b) =>
		key === "name" ? byText(a.id, b.id) : byText(b.updated, a.updated) || byText(a.id, b.id),
	);

export const head = <T extends Item>(items: readonly T[], count: number): readonly T[] =>
	items.slice(0, count);

const apply = <T extends Item>(items: readonly T[], pipeline: Pipeline, command: Command) => {
	switch (command) {
		case "grep": {
			return grep(items, pipeline.grep);
		}
		case "sort": {
			return sort(items, pipeline.sort);
		}
		case "head": {
			return head(items, pipeline.head);
		}
	}
};

/** The items after each command, in order. The last one is the result. */
export const stages = <T extends Item>(
	items: readonly T[],
	pipeline: Pipeline,
): readonly [readonly T[], readonly T[], readonly T[]] => {
	const first = apply(items, pipeline, pipeline.order[0]);
	const second = apply(first, pipeline, pipeline.order[1]);
	return [first, second, apply(second, pipeline, pipeline.order[2])];
};

export const run = <T extends Item>(items: readonly T[], pipeline: Pipeline): readonly T[] =>
	stages(items, pipeline)[2];

const isOneOf = <T extends string>(values: readonly T[], value: string | undefined): value is T =>
	value !== undefined && (values as readonly string[]).includes(value);

const isOrder = (value: readonly Command[]): value is Pipeline["order"] =>
	value.length === COMMANDS.length && COMMANDS.every((command) => value.includes(command));

const argument = (pipeline: Pipeline, command: Command): string => String(pipeline[command]);

/** Between commands in an address. Forms, browsers and chat apps all leave it as it is. */
const JOIN = "-";

/** `grep.all-sort.recent-head.4` */
export const encode = (pipeline: Pipeline): string =>
	pipeline.order.map((command) => `${command}.${argument(pipeline, command)}`).join(JOIN);

const parseCount = (value: string | undefined): number | undefined => {
	const count = value !== undefined && /^\d$/u.test(value) ? Number(value) : 0;
	return count >= HEAD_MIN && count <= HEAD_MAX ? count : undefined;
};

/** Reads what {@link encode} wrote. Anything else gives the default, never an error. */
export const decode = (text: unknown): Pipeline => {
	if (typeof text !== "string") {
		return DEFAULT_PIPELINE;
	}
	const written = text.split(JOIN);
	const parts = new Map(
		written.map((part): [string, string] => {
			const [command = "", ...rest] = part.split(".");
			return [command, rest.join(".")];
		}),
	);
	const order = [...parts.keys()].filter((name) => isOneOf(COMMANDS, name));
	const topic = parts.get("grep");
	const key = parts.get("sort");
	const count = parseCount(parts.get("head"));
	if (
		parts.size !== COMMANDS.length ||
		written.length !== COMMANDS.length ||
		!isOrder(order) ||
		!isOneOf(TOPICS, topic) ||
		!isOneOf(SORT_KEYS, key) ||
		count === undefined
	) {
		return DEFAULT_PIPELINE;
	}
	return { order, grep: topic, sort: key, head: count };
};

export const isDefault = (pipeline: Pipeline): boolean =>
	encode(pipeline) === encode(DEFAULT_PIPELINE);

/** Moves a command one or more places. Moving past either end changes nothing. */
export const move = (pipeline: Pipeline, command: Command, by: number): Pipeline => {
	const from = pipeline.order.indexOf(command);
	const to = from + by;
	if (by === 0 || to < 0 || to >= pipeline.order.length) {
		return pipeline;
	}
	const order = pipeline.order.toSpliced(from, 1).toSpliced(to, 0, command);
	return isOrder(order) ? { ...pipeline, order } : pipeline;
};

export const reorder = (pipeline: Pipeline, order: readonly Command[]): Pipeline =>
	isOrder(order) ? { ...pipeline, order } : pipeline;
