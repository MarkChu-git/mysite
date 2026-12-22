import {
	clock,
	effect,
	frame,
	frameLoop,
	init,
	sampler,
	surface,
	target,
	type Frame,
	type FrameLoopHandle,
} from "vgpu";

import blurShader from "../bloom-blur.wgsl";
import extractShader from "../bloom-extract.wgsl";
import { createFrameHealthMonitor } from "../frame-health.ts";
import presentShader from "../present.wgsl";
import type { Renderer } from "../use-canvas.ts";
import settleShader from "./settle.wgsl";
import stageShader from "./stage.wgsl";
import { makeWord, type Word } from "./word.ts";

export interface Place {
	/** Centre of the glass in CSS pixels, from the left and top of the canvas. */
	readonly x: number;
	readonly y: number;
}

export interface StageLayout {
	readonly prism: Place;
	readonly reeds: Place;
	readonly lens: Place;
	/** Centre of the word in CSS pixels. */
	readonly word: Place;
	/** Font size of the word in CSS pixels, as it appears. */
	readonly em: number;
}

export interface StageOptions {
	readonly lines: readonly string[];
	readonly family: string;
	/** Called before each frame, so that the glass follows the page. */
	readonly layout: () => StageLayout;
	readonly onLost: () => void;
}

export interface StageRenderer extends Renderer {
	readonly point: (x: number, y: number) => void;
}

const HDR = "rgba16float" as const;
const GLOW = 0.42;
/** The wall is further away than the glass, so the word is made larger to appear at its size. */
const WALL_SCALE = (7 + 1.25) / 7;
const LIGHT_MS = 1400;
/** How much of each new frame is shown while things move. The rest comes from the frames before. */
const MOVING_SHARE = 0.16;
const STILL_FRAMES = 10;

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

const easeOut = (t: number): number => 1 - (1 - Math.min(1, t)) ** 3;

export const createStage = async (
	canvas: HTMLCanvasElement,
	options: StageOptions,
): Promise<StageRenderer> => {
	const gpu = await init({ powerPreference: "high-performance" });
	try {
		void gpu.lost.then(options.onLost);
		const output = surface(gpu, canvas, { dpr: [1, 2], clearColor: [0, 0, 0, 1] });
		const linear = sampler(gpu, { minFilter: "linear", magFilter: "linear" });
		const passes = {
			stage: effect(gpu, stageShader, { label: "stage" }),
			extract: effect(gpu, extractShader, { label: "stage-extract" }),
			across: effect(gpu, blurShader, { label: "stage-blur-x" }),
			down: effect(gpu, blurShader, { label: "stage-blur-y" }),
			settle: effect(gpu, settleShader, { label: "stage-settle" }),
			present: effect(gpu, presentShader, { label: "stage-present" }),
		};
		const scene = target(gpu, { size: [1, 1], format: HDR, label: "stage-scene" });
		let kept = target(gpu, { size: [1, 1], format: HDR, label: "stage-kept-a" });
		let next = target(gpu, { size: [1, 1], format: HDR, label: "stage-kept-b" });
		const glowA = target(gpu, { size: [1, 1], format: HDR, label: "stage-glow-a" });
		const glowB = target(gpu, { size: [1, 1], format: HDR, label: "stage-glow-b" });

		let scale = 1;
		let word: Word | undefined;
		let wordEm = 0;
		let loop: FrameLoopHandle | undefined;
		let light = 0;
		let count = 0;
		let pointer = { x: 0, y: 0 };
		let camera = { x: 0, y: 0 };
		const health = createFrameHealthMonitor();
		const time = clock(gpu);

		const resize = () => {
			const [width, height] = output.size;
			const size = [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))] as const;
			for (const each of [scene, kept, next]) {
				each.resize([...size]);
			}
			const small: [number, number] = [Math.ceil(size[0] / 4), Math.ceil(size[1] / 4)];
			glowA.resize(small);
			glowB.resize(small);
			passes.across.set({
				params: { direction: [glowA.texelSize[0] * 1.6, 0], padding: [0, 0] },
				source: glowA,
				linear_sampler: linear,
			});
			passes.down.set({
				params: { direction: [0, glowB.texelSize[1] * 1.6], padding: [0, 0] },
				source: glowB,
				linear_sampler: linear,
			});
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
			passes.extract.set({
				params: { texel: next.texelSize, threshold: 0.75, padding: 0 },
				source: next,
				linear_sampler: linear,
			});
			passes.present.set({
				params: { glow: GLOW, seed: count % 61, padding: [0, 0] },
				scene_texture: next,
				glow_texture: glowA,
				linear_sampler: linear,
			});
		};

		const write = (seconds: number) => {
			const layout = options.layout();
			const ratio = output.dpr * scale;
			const em = layout.em * output.dpr;
			if (!word || Math.abs(em - wordEm) > 1) {
				word?.texture.destroy();
				word = makeWord(gpu, options.lines, options.family, em);
				wordEm = em;
				passes.stage.set({ word_texture: word.texture, word_sampler: linear });
			}
			const place = ({ x, y }: Place, turn: number, size: number) => [
				(x - layout.word.x) / layout.em,
				(layout.word.y - y) / layout.em,
				turn,
				size,
			];
			passes.stage.set({
				stage: {
					size: scene.size,
					origin: [layout.word.x * ratio, layout.word.y * ratio],
					unit: layout.em * ratio,
					shift: [halton(count, 2) - 0.5, halton(count, 3) - 0.5],
					frame: count % 1024,
					dispersion: 1,
					light,
					camera: [camera.x * 0.9, 0.16 + camera.y * 0.35],
					word: [word.half[0] * WALL_SCALE, word.half[1] * WALL_SCALE],
					prism: place(layout.prism, 0.3 + Math.sin(seconds * 0.31) * 0.14 + camera.x * 0.5, 0.66),
					reeds: place(layout.reeds, -0.1 + Math.sin(seconds * 0.23 + 1) * 0.07 - camera.x * 0.25, 0.66),
					lens: place(layout.lens, 0, 0.66),
				},
			});
		};

		const draw = (current: Frame, seconds: number, least: number) => {
			write(seconds);
			bind(count === 0 ? 1 : Math.max(1 / (count + 1), least));
			current.pass(scene, passes.stage);
			current.pass(next, passes.settle);
			current.pass(glowA, passes.extract);
			current.pass(glowB, passes.across);
			current.pass(glowA, passes.down);
			current.pass(output, passes.present);
			[kept, next] = [next, kept];
			count += 1;
		};

		output.onResize(resize);
		resize();
		write(0);
		bind(1);
		await Promise.all([
			passes.stage.compile(scene),
			passes.settle.compile(next),
			passes.extract.compile(glowA),
			passes.across.compile(glowB),
			passes.down.compile(glowA),
			passes.present.compile({ colors: [output.format] }),
		]);

		let started: number | undefined;
		return {
			play: () => {
				loop ??= frameLoop(gpu, (current) => {
					const delta = Math.min(time.deltaTime, 0.05);
					started ??= time.time;
					light = easeOut(((time.time - started) * 1000) / LIGHT_MS);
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
			still: () => {
				light = 1;
				count = 0;
				for (let index = 0; index < STILL_FRAMES; index += 1) {
					frame(gpu, (current) => draw(current, 0, 0));
				}
			},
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
