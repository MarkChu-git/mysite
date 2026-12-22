import {
	clock,
	draw,
	effect,
	frame,
	frameLoop,
	init,
	sampler,
	storage,
	surface,
	target,
	type Frame,
	type FrameLoopHandle,
} from "vgpu";

import type { Grain } from "#/domain/contributions.ts";

import blurShader from "../bloom-blur.wgsl";
import extractShader from "../bloom-extract.wgsl";
import presentShader from "../present.wgsl";
import type { Renderer } from "../use-canvas.ts";
import grainsShader from "./grains.wgsl";
import { makeGrains, STRIDE, type Field, type Pointer } from "./motion.ts";

export interface GrainsOptions {
	readonly grains: readonly Grain[];
	readonly field: (width: number, height: number) => Field;
	/** 0 for noise, 1 for the finished year. */
	readonly order: () => number;
	readonly onLost: () => void;
}

export interface GrainsRenderer extends Renderer {
	readonly point: (pointer: Pointer) => void;
}

const HDR = "rgba16float" as const;
const GLOW = 0.85;

export const createGrains = async (
	canvas: HTMLCanvasElement,
	options: GrainsOptions,
): Promise<GrainsRenderer> => {
	const gpu = await init();
	try {
		void gpu.lost.then(options.onLost);
		const output = surface(gpu, canvas, { dpr: [1, 2], clearColor: [0, 0, 0, 1] });
		const linear = sampler(gpu, { minFilter: "linear", magFilter: "linear" });
		const grains = makeGrains(options.grains);
		const pixels = new Float32Array(grains.data.length);
		const buffer = storage(gpu, grains.data.byteLength, "read");
		const scene = target(gpu, {
			size: [1, 1],
			format: HDR,
			clearColor: [0, 0, 0, 1],
			label: "grains-scene",
		});
		const glowA = target(gpu, { size: [1, 1], format: HDR, label: "grains-glow-a" });
		const glowB = target(gpu, { size: [1, 1], format: HDR, label: "grains-glow-b" });
		const sparks = draw(gpu, {
			shader: grainsShader,
			geometry: { topology: "triangle-strip" },
			vertices: 4,
			instances: options.grains.length,
			blend: { color: { src: "one", dst: "one" }, alpha: { src: "one", dst: "one" } },
			label: "grains",
			set: { grains: buffer, view: { size: [1, 1], light: 1, padding: 0 } },
		});
		const extract = effect(gpu, extractShader, { label: "grains-extract" });
		// Two rounds of blur: a small one that hides the steps of the large one.
		const blurs = [1, 2.4].map((reach) => ({
			reach,
			across: effect(gpu, blurShader, { label: "grains-blur-x" }),
			down: effect(gpu, blurShader, { label: "grains-blur-y" }),
		}));
		const present = effect(gpu, presentShader, { label: "grains-present" });
		const time = clock(gpu);
		let pointer: Pointer = { x: 0, y: 0, isIn: false };
		let loop: FrameLoopHandle | undefined;

		const resize = () => {
			const [width, height] = output.size;
			scene.resize([width, height]);
			glowA.resize([Math.ceil(width / 4), Math.ceil(height / 4)]);
			glowB.resize([Math.ceil(width / 4), Math.ceil(height / 4)]);
			sparks.set({ view: { size: [width, height] } });
			extract.set({
				params: { texel: scene.texelSize, threshold: 0.1, padding: 0 },
				source: scene,
				linear_sampler: linear,
			});
			for (const { reach, across, down } of blurs) {
				across.set({
					params: { direction: [glowA.texelSize[0] * reach, 0], padding: [0, 0] },
					source: glowA,
					linear_sampler: linear,
				});
				down.set({
					params: { direction: [0, glowB.texelSize[1] * reach], padding: [0, 0] },
					source: glowB,
					linear_sampler: linear,
				});
			}
			present.set({
				params: { glow: GLOW, seed: 0, fade: 0.03, padding: 0 },
				scene_texture: scene,
				glow_texture: glowA,
				linear_sampler: linear,
			});
		};

		const paint = (current: Frame, order: number, seconds: number, now: number) => {
			const ratio = output.dpr;
			const field = options.field(output.size[0] / ratio, output.size[1] / ratio);
			grains.step(field, order, pointer, seconds, now);
			for (let index = 0; index < pixels.length; index += 1) {
				const part = index % STRIDE;
				const isColour = part >= 4 && part < 7;
				pixels[index] = (grains.data[index] ?? 0) * (isColour ? 1 : ratio);
			}
			buffer.write(pixels);
			current.pass(scene, sparks);
			current.pass(glowA, extract);
			for (const { across, down } of blurs) {
				current.pass(glowB, across);
				current.pass(glowA, down);
			}
			current.pass(output, present);
		};

		output.onResize(resize);
		resize();
		await Promise.all([
			sparks.compile(scene),
			extract.compile(glowA),
			...blurs.flatMap(({ across, down }) => [across.compile(glowB), down.compile(glowA)]),
			present.compile({ colors: [output.format] }),
		]);

		return {
			play: () => {
				loop ??= frameLoop(gpu, (current) => {
					paint(current, options.order(), Math.min(time.deltaTime, 1 / 30), time.time);
				});
			},
			pause: () => {
				loop?.stop();
				loop = undefined;
			},
			still: () => {
				frame(gpu, (current) => {
					paint(current, 1, 0, 0);
				});
			},
			point: (next) => {
				pointer = next;
			},
			dispose: () => {
				loop?.stop();
				gpu.dispose();
			},
		};
	} catch (error) {
		gpu.dispose();
		throw error;
	}
};
