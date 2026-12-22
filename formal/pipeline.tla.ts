/** Every state the three commands can reach, checked with the code the page runs. */
import {
	COMMANDS,
	DEFAULT_PIPELINE,
	decode,
	encode,
	move,
	stages,
	type Command,
	type Item,
	type Pipeline,
	type SortKey,
	type Topic,
} from "../src/domain/pipeline.ts";

const ITEMS: readonly Item[] = [
	{ id: "a", topics: ["web"], updated: "2026-01-01" },
	{ id: "b", topics: ["ai"], updated: "2026-03-01" },
	{ id: "c", topics: ["ai", "study"], updated: "2026-02-01" },
];

let pipeline: Pipeline = DEFAULT_PIPELINE;

export const moveCommand = (command: Command, by: -2 | -1 | 1 | 2) => {
	pipeline = move(pipeline, command, by);
};
export const setGrep = (grep: Topic) => {
	pipeline = { ...pipeline, grep };
};
export const setSort = (sort: SortKey) => {
	pipeline = { ...pipeline, sort };
};
export const setHead = (head: 1 | 2 | 8) => {
	pipeline = { ...pipeline, head };
};

/** Every command is there, once. */
export const usesEveryCommandOnce = () =>
	new Set<Command>(pipeline.order).size === COMMANDS.length &&
	COMMANDS.every((command) => pipeline.order.includes(command));

/** PIPE-05: the address of every reachable state leads back to it. */
export const survivesTheAddress = () => encode(decode(encode(pipeline))) === encode(pipeline);

/** PIPE-03: no command adds anything, and head keeps its promise wherever it stands. */
export const neverGrows = () => {
	const [first, second, third] = stages(ITEMS, pipeline);
	return (
		first.length <= ITEMS.length &&
		second.length <= first.length &&
		third.length <= second.length &&
		third.length <= pipeline.head
	);
};

/** PIPE-01: whatever the order, nothing without the topic gets through. */
export const onlyTheTopic = () =>
	pipeline.grep === "all" ||
	stages(ITEMS, pipeline)[2].every(({ topics }) => topics.includes(pipeline.grep));
