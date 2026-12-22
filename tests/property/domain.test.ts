import { type Gen, gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { expect } from "vite-plus/test";

import { layout, summarise } from "#/domain/contributions.ts";
import {
	COMMANDS,
	DEFAULT_PIPELINE,
	HEAD_MAX,
	HEAD_MIN,
	SORT_KEYS,
	TOPICS,
	decode,
	encode,
	grep,
	head,
	move,
	run,
	sort,
	stages,
	type Pipeline,
} from "#/domain/pipeline.ts";
import { NM_MAX, NM_MIN, binOf, toBins, toRgb, clampWavelength } from "#/domain/spectrum.ts";
import {
	canSend,
	firstSubmission,
	nextSubmission,
	withPending,
	type SubmissionEvent,
} from "#/domain/submission.ts";

const orders = COMMANDS.flatMap((a) =>
	COMMANDS.flatMap((b) =>
		COMMANDS.filter((c) => new Set([a, b, c]).size === 3).map((c) => [a, b, c] as const),
	),
);
const pipelines: Gen<Pipeline> = gen.record({
	order: gen.constantFrom(...orders),
	grep: gen.constantFrom(...TOPICS),
	sort: gen.constantFrom(...SORT_KEYS),
	head: gen.int({ min: HEAD_MIN, max: HEAD_MAX }),
});
// Few names and few days, so that ties are common.
const items = gen.array(
	gen.record({
		id: gen.constantFrom("a", "b", "c", "d", "e"),
		updated: gen.constantFrom("2026-01-01", "2026-01-02", "2026-02-01"),
		topics: gen.uniqueArray(gen.constantFrom("ai", "web", "infra", "study"), { maxLength: 3 }),
	}),
	{ maxLength: 12 },
);
const nms = gen.int({ min: NM_MIN, max: NM_MAX });

propTest(
	"PIPE-05 every pipeline survives being written into an address and read back",
	property(pipelines, (pipeline) => {
		const text = encode(pipeline);
		expect(decode(text)).toStrictEqual(pipeline);
		expect(new URLSearchParams({ p: text }).toString()).toBe(`p=${text}`);
	}),
);

propTest(
	"PIPE-06 any text gives a pipeline that can be written back as it was, or the default",
	property(
		gen.oneOf(
			gen.string({ maxLength: 40 }),
			gen
				.array(gen.constantFrom("grep", "sort", "head", ".", "-", "ai", "name", "4", "9", "all"), {
					maxLength: 12,
				})
				.map((parts) => parts.join("")),
		),
		(text) => {
			const pipeline = decode(text);
			if (pipeline !== DEFAULT_PIPELINE) {
				expect(encode(pipeline)).toBe(text);
			}
		},
	),
);

propTest(
	"PIPE-01 grep keeps exactly the matching items",
	property(items, gen.constantFrom(...TOPICS), (input, topic) => {
		const kept = grep(input, topic);
		const wanted = (item: (typeof input)[number]) =>
			topic === "all" || (item.topics as readonly string[]).includes(topic);
		expect(kept.every(wanted)).toBe(true);
		expect(kept).toHaveLength(input.filter(wanted).length);
		expect(grep(kept, topic)).toStrictEqual(kept);
	}),
);

propTest(
	"PIPE-02 sort only rearranges, and leaves neighbours in order",
	property(items, gen.constantFrom(...SORT_KEYS), (input, key) => {
		const sorted = sort(input, key);
		const count = (list: typeof input | typeof sorted) =>
			list.map((item) => JSON.stringify(item)).toSorted();
		expect(count(sorted)).toStrictEqual(count(input));
		for (const [index, item] of sorted.entries()) {
			const after = sorted[index + 1];
			if (after) {
				const isInOrder =
					key === "name"
						? item.id <= after.id
						: item.updated > after.updated ||
							(item.updated === after.updated && item.id <= after.id);
				expect(isInOrder).toBe(true);
			}
		}
		expect(sort(sorted, key)).toStrictEqual(sorted);
	}),
);

propTest(
	"PIPE-03 PIPE-04 the result never grows, and each step reads the one before",
	property(items, pipelines, (input, pipeline) => {
		const steps = stages(input, pipeline);
		expect(steps[2]).toStrictEqual(run(input, pipeline));
		let before: readonly (typeof input)[number][] = input;
		for (const [index, command] of pipeline.order.entries()) {
			const now = steps[index] ?? [];
			expect(now.length).toBeLessThanOrEqual(before.length);
			if (command === "head") {
				expect(now).toStrictEqual(head(before, pipeline.head));
				expect(now).toHaveLength(Math.min(before.length, pipeline.head));
			}
			before = now;
		}
	}),
);

propTest(
	"PIPE-04 grep and sort can swap, because only head cares about what came before",
	property(items, pipelines, (input, pipeline) => {
		const first = run(input, { ...pipeline, order: ["grep", "sort", "head"] });
		expect(run(input, { ...pipeline, order: ["sort", "grep", "head"] })).toStrictEqual(first);
		// Taking first can only lose results.
		expect(run(input, { ...pipeline, order: ["head", "grep", "sort"] }).length).toBeLessThanOrEqual(
			first.length,
		);
	}),
);

propTest(
	"moving a command there and back changes nothing, and every order can be reached",
	property(
		pipelines,
		gen.constantFrom(...COMMANDS),
		gen.int({ min: -3, max: 3 }),
		(start, command, by) => {
			const moved = move(start, command, by);
			expect([...moved.order].toSorted()).toStrictEqual([...COMMANDS].toSorted());
			if (moved !== start) {
				expect(moved.order.indexOf(command)).toBe(start.order.indexOf(command) + by);
				expect(move(moved, command, -by)).toStrictEqual(start);
				const others = (order: Pipeline["order"]) => order.filter((name) => name !== command);
				expect(others(moved.order)).toStrictEqual(others(start.order));
			}
		},
	),
);

propTest(
	"GRAIN-01 GRAIN-02 one grain per contribution, in its own day and its own place",
	property(gen.array(gen.int({ min: 0, max: 30 }), { maxLength: 60 }), (days) => {
		const grains = layout(days);
		expect(grains).toHaveLength(days.reduce((a, b) => a + b, 0));
		expect(new Set(grains.map(({ day, offset }) => `${day}:${offset}`)).size).toBe(grains.length);
		for (const [day, count] of days.entries()) {
			const offsets = grains.filter((grain) => grain.day === day).map(({ offset }) => offset);
			expect(offsets).toHaveLength(count);
			// Both sides of the middle line stay level.
			const reach = Math.max(0, ...offsets) + Math.min(0, ...offsets);
			expect(reach === 0 || reach === 1).toBe(true);
		}
	}),
);

propTest(
	"GRAIN-07 the summary agrees with the days",
	property(gen.array(gen.int({ min: 0, max: 4 }), { minLength: 1, maxLength: 40 }), (days) => {
		const from = "2026-01-01";
		const total = days.reduce((a, b) => a + b, 0);
		const { activeDays, longestStreak, busiest } = summarise({ from, total, days });
		const runs = days
			.map((count) => (count > 0 ? "x" : " "))
			.join("")
			.split(" ");
		expect(longestStreak).toBe(Math.max(...runs.map((run_) => run_.length)));
		expect(activeDays).toBe(days.filter((count) => count > 0).length);
		expect(busiest.count).toBe(Math.max(...days));
	}),
);

propTest(
	"every wavelength has a bin and a colour a screen can show",
	property(nms, (nm) => {
		expect(binOf(nm)).toBeGreaterThanOrEqual(0);
		expect(binOf(nm)).toBeLessThan(64);
		const rgb = toRgb(nm);
		expect(Math.max(...rgb)).toBeCloseTo(1);
		expect(Math.min(...rgb)).toBeGreaterThanOrEqual(0);
	}),
);

propTest(
	"any number becomes a wavelength",
	property(gen.float64(), (value) => {
		const nm = clampWavelength(value);
		expect(Number.isInteger(nm) && nm >= NM_MIN && nm <= NM_MAX).toBe(true);
	}),
);

propTest(
	"bins lose no light",
	property(
		gen.array(gen.record({ nm: nms, count: gen.int({ min: 0, max: 9 }) }), { maxLength: 20 }),
		(counts) => {
			expect(toBins(counts).reduce((a, b) => a + b, 0)).toBe(
				counts.reduce((sum, { count }) => sum + count, 0),
			);
		},
	),
);

const events = gen.oneOf(
	gen.int({ min: 380, max: 384 }).map((nm): SubmissionEvent => ({ type: "pick", nm })),
	gen.constantFrom<SubmissionEvent>(
		{ type: "send" },
		{ type: "kept" },
		{ type: "refused", problem: "busy" },
		{ type: "refused", problem: "failed" },
	),
);

propTest(
	"LIGHT-07 whatever happens, the page claims only what the server confirmed",
	property(gen.array(events, { maxLength: 20 }), (story) => {
		let state = firstSubmission(380);
		const confirmed = new Set<number | undefined>([undefined]);
		for (const event of story) {
			const before = state;
			state = nextSubmission(state, event);
			if (event.type === "kept") {
				confirmed.add(before.sending);
			}
			expect(confirmed.has(state.kept)).toBe(true);
			expect(canSend(state) && state.sending !== undefined).toBe(false);
			if (event.type === "refused") {
				expect(state.kept).toBe(before.kept);
			}
		}
	}),
);

propTest(
	"LIGHT-07 the spectrum shown while sending always adds up",
	property(
		gen.uniqueArray(gen.int({ min: 380, max: 384 }), { maxLength: 5 }),
		gen.array(events, { maxLength: 12 }),
		(lit, story) => {
			const state = story.reduce(nextSubmission, firstSubmission(380));
			const kept = state.kept === undefined ? [] : [state.kept];
			const counts = [...new Set([...lit, ...kept])].map((nm) => ({ nm, count: 1 }));
			const shown = withPending({ total: counts.length, counts }, state);
			expect(shown.counts.reduce((sum, { count }) => sum + count, 0)).toBe(shown.total);
			expect(shown.counts.every(({ count }) => count > 0)).toBe(true);
		},
	),
);
