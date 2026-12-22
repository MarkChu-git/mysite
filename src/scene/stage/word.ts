import { texture, type Gpu } from "vgpu";

/** How far the word's texture extends past the letters, in ems, so that blur has room. */
const MARGIN = 0.9;
const MAX_WIDTH = 4096;
/** Height of a capital letter, and the distance between two lines, in ems. */
const CAPITAL = 0.73;
export const LEADING = 0.86;

export interface Word {
	readonly texture: ReturnType<typeof texture>;
	/** Half the size of the texture, in ems. */
	readonly half: readonly [number, number];
	/** How far the middle of the capitals is below the middle of the line on the page, in ems. */
	readonly drop: number;
}

const context2d = (width: number, height: number): OffscreenCanvasRenderingContext2D => {
	const context = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
	if (!context) {
		throw new Error("No 2D canvas");
	}
	return context;
};

/** Halves a picture again and again and then doubles it back, which blurs it evenly everywhere. */
const soften = (source: OffscreenCanvas, by: number): Uint8ClampedArray => {
	const { width, height } = source;
	const draw = (from: OffscreenCanvas, factor: number): OffscreenCanvas => {
		const context = context2d(Math.ceil(width / factor), Math.ceil(height / factor));
		context.imageSmoothingQuality = "high";
		context.drawImage(from, 0, 0, context.canvas.width, context.canvas.height);
		return context.canvas;
	};
	let current = source;
	for (let factor = 2; factor <= by; factor *= 2) {
		current = draw(current, factor);
	}
	for (let factor = by / 2; factor >= 1; factor /= 2) {
		current = draw(current, factor);
	}
	const context = context2d(width, height);
	context.drawImage(current, 0, 0);
	return context.getImageData(0, 0, width, height).data;
};

/** Draws the word in the page's own font and keeps it sharp, soft and very soft in one texture. */
export const makeWord = (gpu: Gpu, lines: readonly string[], family: string, em: number): Word => {
	const measure = context2d(1, 1);
	const font = (size: number) => `620 ${size}px ${family}`;
	measure.font = font(100);
	measure.letterSpacing = "-4px";
	const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down100 } = measure.measureText("M");
	const widths = lines.map((line) => measure.measureText(line).width / 100);
	const wide = Math.max(...widths);
	const across = wide + MARGIN * 2;
	const down = CAPITAL + LEADING * (lines.length - 1) + MARGIN * 2;
	const size = Math.min(em, MAX_WIDTH / across);
	const width = Math.ceil(across * size);
	const height = Math.ceil(down * size);

	const sharp = context2d(width, height);
	sharp.font = font(size);
	sharp.letterSpacing = `${-0.04 * size}px`;
	sharp.fillStyle = "white";
	for (const [index, line] of lines.entries()) {
		const indent = (wide - (widths[index] ?? 0)) / 2;
		sharp.fillText(line, (MARGIN + indent) * size, (MARGIN + CAPITAL + LEADING * index) * size);
	}

	const image = sharp.getImageData(0, 0, width, height);
	const step = 2 ** Math.round(Math.log2(size / 14));
	const soft = soften(sharp.canvas, step);
	const softest = soften(sharp.canvas, step * 4);
	for (let index = 0; index < image.data.length; index += 4) {
		image.data[index] = image.data[index + 3] ?? 0;
		image.data[index + 1] = soft[index + 3] ?? 0;
		image.data[index + 2] = softest[index + 3] ?? 0;
		image.data[index + 3] = 255;
	}

	const drawn = texture(gpu, {
		kind: "2d",
		size: [width, height],
		format: "rgba8unorm",
		usage: ["texture_binding", "copy_dst", "render_attachment"],
		label: "word",
	});
	gpu.gpu.queue.writeTexture(
		{ texture: drawn.gpu },
		image.data,
		{ bytesPerRow: width * 4 },
		[width, height],
	);
	return { texture: drawn, half: [across / 2, down / 2], drop: (up - down100) / 200 - CAPITAL / 2 };
};
