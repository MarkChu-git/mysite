import { effect, sampler, surface, target, type Frame, type Gpu, type Target } from "vgpu";

import blurShader from "./bloom-blur.wgsl";
import extractShader from "./bloom-extract.wgsl";

/** Holds more light than a screen can show, which is what a glow is made from. */
export const HDR = "rgba16float" as const;

export interface Glow {
	/** The blurred light, a quarter of the size of the picture it came from. */
	readonly texture: Target;
	readonly resize: (width: number, height: number) => void;
	/** Says which picture to take the light from. */
	readonly from: (source: Target) => void;
	readonly compile: () => Promise<unknown>;
	readonly draw: (frame: Frame) => void;
}

/** What both scenes start with: the canvas, and a sampler for all the pictures in between. */
export const open = (gpu: Gpu, canvas: HTMLCanvasElement) => ({
	output: surface(gpu, canvas, { dpr: [1, 2], clearColor: [0, 0, 0, 1] }),
	linear: sampler(gpu, { minFilter: "linear", magFilter: "linear" }),
});

/** Light above `threshold`, spread in two rounds: a small one hides the steps of the large one. */
export const createGlow = (
	gpu: Gpu,
	linear: ReturnType<typeof sampler>,
	threshold: number,
): Glow => {
	const small = () => target(gpu, { size: [1, 1], format: HDR, label: "glow" });
	const texture = small();
	const spare = small();
	const extract = effect(gpu, extractShader, { label: "glow-extract" });
	const blurs = [1, 2.4].map((reach) => ({
		reach,
		across: effect(gpu, blurShader, { label: "glow-blur-x" }),
		down: effect(gpu, blurShader, { label: "glow-blur-y" }),
	}));
	return {
		texture,
		resize: (width, height) => {
			texture.resize([Math.ceil(width / 4), Math.ceil(height / 4)]);
			spare.resize([Math.ceil(width / 4), Math.ceil(height / 4)]);
			for (const { reach, across, down } of blurs) {
				across.set({
					params: { direction: [texture.texelSize[0] * reach, 0], padding: [0, 0] },
					source: texture,
					linear_sampler: linear,
				});
				down.set({
					params: { direction: [0, spare.texelSize[1] * reach], padding: [0, 0] },
					source: spare,
					linear_sampler: linear,
				});
			}
		},
		from: (source) => {
			extract.set({
				params: { texel: source.texelSize, threshold, padding: 0 },
				source,
				linear_sampler: linear,
			});
		},
		compile: () =>
			Promise.all([
				extract.compile(texture),
				...blurs.flatMap(({ across, down }) => [across.compile(spare), down.compile(texture)]),
			]),
		draw: (frame) => {
			frame.pass(texture, extract);
			for (const { across, down } of blurs) {
				frame.pass(spare, across);
				frame.pass(texture, down);
			}
		},
	};
};
