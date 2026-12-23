import { describe, expect, it } from "vite-plus/test";

import {
	FIRST,
	isMoving,
	isWanted,
	next,
	type Canvas,
	type CanvasEvent,
} from "#/scene/lifecycle.ts";

const after = (...events: readonly CanvasEvent[]): Canvas => events.reduce(next, FIRST);
const LIVE = [{ type: "start" }, { type: "started" }, { type: "screen", on: true }] as const;

describe("the life of a canvas", () => {
	it("moves only when live, on screen, on a visible page and welcome", () => {
		expect(isMoving(after(...LIVE))).toBe(true);
	});

	it.each([
		["GRAIN-12 off screen", { type: "screen", on: false }],
		["GRAIN-13 calm", { type: "motion", calm: true }],
		["on a hidden page", { type: "page", shown: false }],
		["GRAIN-11 lost", { type: "lost" }],
		["after it left", { type: "leave" }],
	] as const)("%s it stops", (_case, event) => {
		expect(isMoving(after(...LIVE, event))).toBe(false);
	});

	it.each([
		["waiting", [], false],
		["starting", [{ type: "start" }], true],
		["live", [{ type: "start" }, { type: "started" }], true],
		["failed", [{ type: "start" }, { type: "failed" }], false],
		["failed", [{ type: "start" }, { type: "lost" }], false],
		["failed", [{ type: "start" }, { type: "started" }, { type: "failed" }], false],
		["failed", [{ type: "start" }, { type: "started" }, { type: "lost" }], false],
		["gone", [{ type: "start" }, { type: "started" }, { type: "leave" }], false],
		["gone", [{ type: "start" }, { type: "leave" }], false],
		["gone", [{ type: "leave" }], false],
		["gone", [{ type: "start" }, { type: "failed" }, { type: "leave" }], false],
	] as const)("GRAIN-14 is %s after %j", (phase, events, wanted) => {
		const canvas = after(...events);
		expect(canvas.phase).toBe(phase);
		expect(isWanted(canvas)).toBe(wanted);
	});

	it("starts off screen, on a visible page, with motion", () => {
		expect(FIRST).toStrictEqual({
			phase: "waiting",
			onScreen: false,
			pageShown: true,
			calm: false,
		});
	});

	it("GRAIN-13 keeps everything else when motion is turned off", () => {
		expect(after(...LIVE, { type: "motion", calm: true })).toStrictEqual({
			phase: "live",
			onScreen: true,
			pageShown: true,
			calm: true,
		});
	});

	it("GRAIN-14 never comes back once gone", () => {
		const gone = after({ type: "start" }, { type: "leave" });
		for (const type of ["start", "started", "failed", "lost", "leave"] as const) {
			expect(next(gone, { type }).phase, type).toBe("gone");
		}
	});

	it("cannot start twice, or be live before it starts", () => {
		expect(after({ type: "started" }).phase).toBe("waiting");
		expect(after({ type: "start" }, { type: "started" }, { type: "start" }).phase).toBe("live");
	});

	it("moves again when all is well again", () => {
		expect(
			isMoving(after(...LIVE, { type: "page", shown: false }, { type: "page", shown: true })),
		).toBe(true);
	});
});
