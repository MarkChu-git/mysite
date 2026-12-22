import { clock, effect, frameLoop, init, target, type Frame, type FrameLoopHandle } from "vgpu";

import { createFrameHealthMonitor } from "../frame-health.ts";
import { createGlow, HDR, open } from "../glow.ts";
import presentShader from "../present.wgsl";
import type { Renderer } from "../use-canvas.ts";
import settleShader from "./settle.wgsl";
import stageShader from "./stage.wgsl";
import { makeWord, type Word } from "./word.ts";

export interface StageLayout {
	/** Where the middle of each glass is across the canvas, in CSS pixels. */
	readonly prism: number;
	readonly reeds: number;
	readonly lens: number;
	/** How far down the middle of the glass is, in CSS pixels. */
	readonly table: number;
	/** The size of the glass in CSS pixels: what the picture is measured in. */
	readonly unit: number;
	/** Centre of the word in CSS pixels. */
	readonly word: { readonly x: number; readonly y: number };
	/** Font size of the word in CSS pixels, as it appears. */
	readonly em: number;
	readonly lines: readonly string[];
}

export interface StageOptions {
	readonly family: string;
	/** Called before each frame, so that the glass follows the page. */
	readonly layout: () => StageLayout;
	readonly onLost: () => void;
}

export interface StageRenderer extends Renderer {
	/** Says that a glass has moved. Only a picture at rest needs to know. */
	readonly refresh: () => void;
	readonly point: (x: number, y: number) => void;
}

const GLOW = 0.3;
/** How far below the middle of the table the floor is, in units. */
const FLOOR = 0.47;
/** The size of each glass, and how far it reaches down from its middle before that. */
const GLASS = {
	prism: { size: 0.51, foot: 0.84 },
	reeds: { size: 0.49, foot: 0.8 },
	lens: { size: 0.37, foot: 0.74 },
} as const;
/** The wall is further away than the glass, so the word is made larger to appear at its size. */
const WALL_SCALE = (7 + 1.25) / 7;
const CAMERA_Y = 0.16;
const LIGHT_SECONDS = 1.6;
/** The glass comes in from the right, one piece after another, and bends the word on its way. */
const ENTER_SECONDS = 2.6;
const ENTER_STAGGER = 0.16;
/** How much of each new frame is shown while things move. The rest comes from the frames before. */
const MOVING_SHARE = 0.16;
const STILL_FRAMES = 24;

const approach = (from: number, to: number, seconds: number, rate: number): number =>
	from + (to - from) * (1 - Math.exp(-rate * seconds));

/** The Halton sequence: spreads points evenly however many are used. */
const halton = (index: number, base: number): number => {
	let result = 0;
	let fraction = 1;
	for (let rest = (index % 1024) + 1; rest > 0; rest = Math.floor(rest / base)) {
		fraction /= base;
		result += fraction * (rest % base);
	}
	return result;
};

const smooth = (t: number): number => {
	const inside = Math.min(1, Math.max(0, t));
	return inside * inside * (3 - 2 * inside);
};

const easeOut = (t: number): number => 1 - (1 - Math.min(1, Math.max(0, t))) ** 4;

export const createStage = async (
	canvas: HTMLCanvasElement,
	options: StageOptions,
): Promise<StageRenderer> => {
	const gpu = await init({ powerPreference: "high-performance" });
	try {
		void gpu.lost.then(options.onLost);
		const { output, linear } = open(gpu, canvas);
		const glow = createGlow(gpu, linear, 0.75);
		const passes = {
			stage: effect(gpu, stageShader, { label: "stage" }),
			settle: effect(gpu, settleShader, { label: "stage-settle" }),
			present: effect(gpu, presentShader, { label: "stage-present" }),
		};
		const scene = target(gpu, { size: [1, 1], format: HDR, label: "stage-scene" });
		let kept = target(gpu, { size: [1, 1], format: HDR, label: "stage-kept-a" });
		let next = target(gpu, { size: [1, 1], format: HDR, label: "stage-kept-b" });

		let scale = 1;
		let word: Word | undefined;
		let wordKey = "";
		let loop: FrameLoopHandle | undefined;
		/** Seconds since the light went on. */
		let age = 0;
		let count = 0;
		let isStill = false;
		let pointer = { x: 0, y: 0 };
		let camera = { x: 0, y: 0 };
		const health = createFrameHealthMonitor();
		const time = clock(gpu);

		const resize = () => {
			const [width, height] = output.size;
			const size = [
				Math.max(1, Math.round(width * scale)),
				Math.max(1, Math.round(height * scale)),
			] as const;
			for (const each of [scene, kept, next]) {
				each.resize([...size]);
			}
			glow.resize(...size);
			count = 0;
		};

		/** Points the passes at the picture that is about to be written. */
		const bind = (share: number) => {
			passes.settle.set({
				params: { share },
				new_texture: scene,
				old_texture: kept,
				linear_sampler: linear,
			});
			glow.from(next);
			passes.present.set({
				params: {
					glow: GLOW * easeOut(age / LIGHT_SECONDS),
					seed: count % 61,
					fade: 0.28,
					padding: 0,
				},
				scene_texture: next,
				glow_texture: glow.texture,
				linear_sampler: linear,
			});
		};

		const write = (seconds: number) => {
			const layout = options.layout();
			const ratio = output.dpr * scale;
			const em = Math.round(layout.em * output.dpr);
			const key = [em, ...layout.lines].join(",");
			if (!word || key !== wordKey) {
				word?.texture.destroy();
				word = makeWord(gpu, layout.lines, options.family, em);
				wordKey = key;
				passes.stage.set({ word_texture: word.texture, word_sampler: linear });
			}
			const start = output.size[0] / output.dpr / layout.unit + 1;
			const across = (x: number) => (x - layout.word.x) / layout.unit;
			const place = (name: keyof typeof GLASS, turn: number, index: number) => {
				const away = 1 - easeOut((age - 0.25 - index * ENTER_STAGGER) / ENTER_SECONDS);
				const { size, foot } = GLASS[name];
				return [across(layout[name]) + away * start, size * foot - FLOOR, turn + away * 2.4, size];
			};
			// Past the middle the prism turns around, so that it always has letters to look at.
			const facing = 0.3 - 0.6 * smooth((across(layout.prism) - 0.5) / 0.9);
			const onWall = (layout.em / layout.unit) * WALL_SCALE;
			passes.stage.set({
				stage: {
					size: scene.size,
					origin: [layout.word.x * ratio, layout.table * ratio],
					unit: layout.unit * ratio,
					shift: [halton(count, 2) - 0.5, halton(count, 3) - 0.5],
					frame: count % 1024,
					floor_y: -FLOOR,
					light: easeOut(age / LIGHT_SECONDS),
					camera: [camera.x * 0.9, CAMERA_Y + camera.y * 0.35],
					word: [word.half[0] * onWall, word.half[1] * onWall],
					// Seen from the resting camera, the word is exactly where the page has its title.
					word_at: [
						0,
						((layout.table - layout.word.y) / layout.unit) * WALL_SCALE -
							word.drop * onWall -
							CAMERA_Y * (WALL_SCALE - 1),
					],
					prism: place("prism", facing + Math.sin(seconds * 0.31) * 0.14 + camera.x * 0.5, 0),
					reeds: place("reeds", -0.1 + Math.sin(seconds * 0.23 + 1) * 0.07 - camera.x * 0.25, 1),
					lens: place("lens", 0, 2),
				},
			});
		};

		const draw = (current: Frame, seconds: number, least: number) => {
			write(seconds);
			bind(count === 0 ? 1 : Math.max(1 / (count + 1), least));
			current.pass(scene, passes.stage);
			current.pass(next, passes.settle);
			glow.draw(current);
			current.pass(output, passes.present);
			[kept, next] = [next, kept];
			count += 1;
		};

		resize();
		write(0);
		bind(1);
		await Promise.all([
			passes.stage.compile(scene),
			passes.settle.compile(next),
			glow.compile(),
			passes.present.compile({ colors: [output.format] }),
		]);

		/** Draws a picture that does not move: smooths the edges over a few frames, and then rests. */
		const still = () => {
			loop?.stop();
			isStill = true;
			age = Number.POSITIVE_INFINITY;
			count = 0;
			delete canvas.dataset["rest"];
			loop = frameLoop(gpu, (current) => {
				draw(current, 0, 0);
				if (count >= STILL_FRAMES) {
					loop?.stop();
					loop = undefined;
					canvas.dataset["rest"] = "";
				}
			});
		};
		/** Draws a picture at rest again after something in it has moved. */
		const refresh = () => {
			if (isStill) {
				still();
			}
		};
		output.onResize(resize);

		return {
			play: () => {
				isStill = false;
				loop ??= frameLoop(gpu, (current) => {
					const delta = Math.min(time.deltaTime, 0.05);
					age += delta;
					camera = {
						x: approach(camera.x, pointer.x, delta, 3.2),
						y: approach(camera.y, pointer.y, delta, 3.2),
					};
					draw(current, time.time, MOVING_SHARE);
					// A slow device gets fewer pixels instead of fewer frames.
					const sample = { deltaMs: time.deltaTime * 1000, active: true, rendered: true };
					if (scale > 0.5 && health.record(sample).downgrade) {
						scale = Math.max(0.5, scale * 0.7);
						health.reset();
						resize();
					}
				});
			},
			pause: () => {
				loop?.stop();
				loop = undefined;
			},
			still,
			refresh,
			point: (x, y) => {
				pointer = { x, y };
			},
			dispose: () => {
				loop?.stop();
				word?.texture.destroy();
				gpu.dispose();
			},
		};
	} catch (error) {
		gpu.dispose();
		throw error;
	}
};
