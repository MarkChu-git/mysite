/**
 * LIGHT-06, LIGHT-08, LIGHT-09: the real code and the real SQL, with visitors, midnight and the
 * nightly clean-up in any order, and with the statements of requests that overlap in any order.
 *
 * `formal/proofs/visits.dfy` proves the same rules for the protocol. This checks that the code
 * follows it, for two visitors and as many overlaps as there are runs.
 */
import { fileURLToPath } from "node:url";

import { cloudflare } from "@anomaly/tear-cloudflare";
import { effect } from "@anomaly/tear/host/effect";
import { assert, choice, env, expect, test, type Choice } from "@anomaly/tear/mbt";

const VISITORS = ["192.0.2.1", "192.0.2.2"] as const;
/** One click; the same click sent twice because an answer was lost; and several tabs at once. */
const SENT = [[500], [510], [510, 510], [500, 510, 700]] as const;
const HOUR_MS = 3_600_000;

interface Together {
	readonly from: string;
	readonly nms: readonly number[];
}
interface WorkerAction {
	readonly worker: {
		readonly method?: string;
		readonly path?: string;
		readonly kind?: "scheduled";
		readonly body?: Together;
	};
}
type Action = WorkerAction | ReturnType<typeof env.advance>;

interface Snapshot {
	readonly spectrum: readonly { readonly nm: number; readonly count: number }[];
	readonly visits: readonly {
		readonly visitor: string;
		readonly day: string;
		readonly nm: number;
	}[];
	readonly salts: readonly { readonly day: string }[];
	readonly now: number;
}

const worker = cloudflare({
	wrangler: fileURLToPath(new URL("wrangler.toml", import.meta.url)),
	runtime: effect({ patchBuiltins: true }),
	observe: (_node, cf): Snapshot => {
		const isReady =
			cf.d1("DB", "SELECT name FROM sqlite_schema WHERE name = 'visit_day'").length > 0;
		const all = <T>(sql: string): T[] => (isReady ? cf.d1<T>("DB", sql) : []);
		return {
			spectrum: all("SELECT nm, count FROM spectrum WHERE count > 0 ORDER BY nm"),
			visits: all("SELECT visitor, day, nm FROM visit ORDER BY day, visitor"),
			salts: all("SELECT day FROM salt ORDER BY day"),
			now: cf.nowMs(),
		};
	},
});

interface State {
	isReady: boolean;
	/** What each visitor sent last on each day: any one of these may be the one that stays. */
	left: Record<string, readonly number[]>;
}

/** What the database held when everything was last at rest. */
const seen = (snapshots: unknown): Snapshot =>
	(snapshots as { readonly worker?: Snapshot }).worker ?? {
		spectrum: [],
		visits: [],
		salts: [],
		now: 0,
	};
const dayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
const sum = (numbers: readonly number[]): number => numbers.reduce((a, b) => a + b, 0);

export default test<Action, State, { worker: typeof worker }>({
	id: "spectrum",
	maxSteps: 16,
	hosts: { worker },
	horizonMs: 0,
	state: () => ({ isReady: false, left: {} }),
	cover: { "a visitor on two days": 5, "tabs at once": 5, "something was forgotten": 5 },
	choices: ({ state }): Choice<Action>[] => {
		if (!state.isReady) {
			return [choice<Action>({ worker: { path: "/setup" } })];
		}
		return [
			...VISITORS.flatMap((from) =>
				SENT.map((nms) =>
					choice<Action>(
						{ worker: { method: "POST", path: "/together", body: { from, nms } } },
						nms.length,
					),
				),
			),
			choice<Action>({ worker: { kind: "scheduled" } }, 4),
			choice<Action>(env.advance(7 * HOUR_MS), 2),
			choice<Action>(env.advance(24 * HOUR_MS), 5),
		];
	},
	reply: ({ state, snapshots }, { action }, reply) => {
		const { path, body } = action as WorkerAction["worker"];
		if (path === "/setup") {
			state.isReady = true;
			return;
		}
		if (body === undefined) {
			return;
		}
		// The clock stands still during a request, so the last snapshot knows the day.
		state.left[`${dayOf(seen(snapshots).now)} ${body.from}`] = body.nms;
		const answer = JSON.stringify((reply as { readonly body: unknown }).body);
		assert(!/[1345]\d\d/u.test(answer), "every-request-succeeds", answer);
	},
	check: (w) => {
		const { spectrum, visits, salts, now } = seen(w.snapshots);
		const left = Object.entries(w.state.left);
		expect(sum(spectrum.map(({ count }) => count)), "each-visitor-counts-once-a-day").toEqual(
			left.length,
		);
		for (const { nm, count } of spectrum) {
			const most = left.filter(([, nms]) => nms.includes(nm)).length;
			assert(count <= most, "only-what-was-left-counts", `${count} at ${nm} nm, at most ${most}`);
		}
		for (const { nm } of visits) {
			const isCounted = spectrum.some((line) => line.nm === nm);
			assert(isCounted, "every-visit-is-in-the-light", `${nm} nm is missing`);
		}
		expect(new Set(salts.map(({ day }) => day)).size, "one-secret-a-day").toEqual(salts.length);
		const today = dayOf(now);
		const yesterday = dayOf(now - 24 * HOUR_MS);
		for (const day of [today, yesterday]) {
			const visitors = left.filter(([key]) => key.startsWith(day)).length;
			const kept = visits.filter((visit) => visit.day === day).length;
			expect(kept, "nobody-is-forgotten-too-soon").toEqual(visitors);
		}
		assert(!JSON.stringify([visits, salts]).includes("192.0.2"), "no-address-is-kept");

		const names = left.map(([key]) => key.slice(11));
		if (new Set(names).size < names.length) {
			w.collect("a visitor on two days");
		}
		if (left.some(([, nms]) => nms.length > 2)) {
			w.collect("tabs at once");
		}
		if (visits.length < left.length) {
			w.collect("something was forgotten");
		}
	},
});
