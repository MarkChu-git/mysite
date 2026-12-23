import {
	clock,
	draw,
	effect,
	frame,
	frameLoop,
	init,
	storage,
	target,
	type Frame,
	type FrameLoopHandle,
} from "vgpu";

import type { Grain } from "#/domain/contributions.ts";

import { createGlow, HDR, open } from "../glow.ts";
import presentShader from "../present.wgsl";
import type { Renderer } from "../use-canvas.ts";
import grainsShader from "./grains.wgsl";
import { makeGrains, STRIDE, type Field, type Pointer } from "./motion.ts";

export interface GrainsOptions {
	readonly grains: readonly Grain[];
	readonly field: (width: number, height: number) => Field;
	/** 0 for noise, 1 for the finished lines. */
	readonly order: () => number;
	readonly onLost: () => void;
}

export interface GrainsRenderer extends Renderer {
	readonly point: (pointer: Pointer) => void;
}

const GLOW = 0.85;
/** A line that runs down the screen has its days closer together, and their light adds up. */
const TALL_GLOW = 0.5;

export const createGrains = async (
	canvas: HTMLCanvasElement,
	options: GrainsOptions,
): Promise<GrainsRenderer> => {
	const gpu = await init();
	try {
		void gpu.lost.then(options.onLost);
		const { output, linear } = open(gpu, canvas);
		const grains = makeGrains(options.grains);
		const pixels = new Float32Array(grains.data.length);
		const buffer = storage(gpu, grains.data.byteLength, "read");
		const scene = target(gpu, {
			size: [1, 1],
			format: HDR,
			clearColor: [0, 0, 0, 1],
			label: "grains-scene",
		});
		const glow = createGlow(gpu, linear, 0.1);
		const sparks = draw(gpu, {
			shader: grainsShader,
			geometry: { topology: "triangle-strip" },
			vertices: 4,
			instances: options.grains.length,
			blend: { color: { src: "one", dst: "one" }, alpha: { src: "one", dst: "one" } },
			label: "grains",
			set: { grains: buffer, view: { size: [1, 1], light: 1, padding: 0 } },
		});
		const present = effect(gpu, presentShader, { label: "grains-present" });
		const time = clock(gpu);
		let pointer: Pointer = { x: 0, y: 0, isIn: false };
		let loop: FrameLoopHandle | undefined;

		const resize = () => {
			const [width, height] = output.size;
			scene.resize([width, height]);
			glow.resize(width, height);
			glow.from(scene);
			sparks.set({ view: { size: [width, height] } });
			present.set({
				params: { glow: width < height ? TALL_GLOW : GLOW, seed: 0, fade: 0.03, padding: 0 },
				scene_texture: scene,
				glow_texture: glow.texture,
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
			glow.draw(current);
			current.pass(output, present);
		};

		resize();
		await Promise.all([
			sparks.compile(scene),
			glow.compile(),
			present.compile({ colors: [output.format] }),
		]);

		const still = () => {
			frame(gpu, (current) => {
				paint(current, 1, 0, 0);
			});
		};
		output.onResize(resize);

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
			still,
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
