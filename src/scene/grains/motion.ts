/** Where every grain is at a moment. No graphics here, so that it can be tested. */
import type { Grain } from "#/domain/contributions.ts";
import { NM_MAX, NM_MIN, toRgb } from "#/domain/spectrum.ts";

export interface Field {
	readonly width: number;
	readonly height: number;
	/** Time runs down the screen when it is taller than wide. */
	readonly isTall: boolean;
	readonly days: number;
	/** The furthest any grain is from the middle line. */
	readonly reach: number;
	/** The part of the canvas the year fills, in CSS pixels. */
	readonly box: {
		readonly left: number;
		readonly top: number;
		readonly width: number;
		readonly height: number;
	};
}

export interface Pointer {
	readonly x: number;
	readonly y: number;
	readonly isIn: boolean;
}

/** Numbers per grain in {@link Grains.data}: position, streak, colour and size. */
export const STRIDE = 8;

const STIFFNESS = 46;
const DAMPING = 7.5;
const PUSH = 5200;
const RADIUS = 92;
/** Seconds of movement that a streak shows. */
const STREAK = 0.02;
const COLOURS = Array.from({ length: 65 }, (_, index) =>
	toRgb(NM_MAX - (index / 64) * (NM_MAX - NM_MIN)),
);

export const homeOf = ({ day, offset }: Grain, field: Field): readonly [number, number] => {
	const { box, days, reach, isTall } = field;
	const along = (day + 0.5) / days;
	const across = 0.5 + offset / (reach * 2 + 1);
	return isTall
		? [box.left + across * box.width, box.top + along * box.height]
		: [box.left + along * box.width, box.top + (1 - across) * box.height];
};

/** Repeatable noise, so that a visit looks the same after a resize. */
const noise = (index: number, salt: number): number => {
	const value = Math.sin(index * 12.9898 + salt * 78.233) * 43_758.5453;
	return value - Math.floor(value);
};

const smooth = (t: number): number => {
	const x = Math.min(1, Math.max(0, t));
	return x * x * x * (x * (x * 6 - 15) + 10);
};

export interface Grains {
	readonly data: Float32Array<ArrayBuffer>;
	/** Moves everything on by `seconds`. `order` is 0 for noise and 1 for the finished year. */
	readonly step: (
		field: Field,
		order: number,
		pointer: Pointer,
		seconds: number,
		time: number,
	) => void;
}

export const makeGrains = (grains: readonly Grain[]): Grains => {
	const count = grains.length;
	const data = new Float32Array(count * STRIDE);
	const push = new Float32Array(count * 2);
	const speed = new Float32Array(count * 2);

	return {
		data,
		step: (field, order, pointer, seconds, time) => {
			for (const [index, grain] of grains.entries()) {
				const at = index * STRIDE;
				const pair = index * 2;
				const [homeX, homeY] = homeOf(grain, field);
				// The year arrives in the order it happened, each grain a little on its own.
				const lead = (grain.day / field.days) * 0.42 + noise(index, 3) * 0.18;
				const settled = smooth((order - lead) / 0.4);
				const loose = 1 - settled;
				const drift = loose * 14;
				const x =
					homeX * settled +
					(noise(index, 1) * 1.1 - 0.05) * field.width * loose +
					Math.sin(time * 0.35 + index) * drift;
				const y =
					homeY * settled +
					// Starts under the text, which stays easy to read.
					(0.28 + noise(index, 2) * 0.8) * field.height * loose +
					Math.cos(time * 0.29 + index * 1.7) * drift;

				let pushX = push[pair] ?? 0;
				let pushY = push[pair + 1] ?? 0;
				let speedX = speed[pair] ?? 0;
				let speedY = speed[pair + 1] ?? 0;
				let forceX = -STIFFNESS * pushX - DAMPING * speedX;
				let forceY = -STIFFNESS * pushY - DAMPING * speedY;
				if (pointer.isIn) {
					const dx = x + pushX - pointer.x;
					const dy = y + pushY - pointer.y;
					const distance = Math.hypot(dx, dy) || 1;
					if (distance < RADIUS) {
						const force = PUSH * (1 - distance / RADIUS) ** 2;
						forceX += (dx / distance) * force;
						forceY += (dy / distance) * force;
					}
				}
				speedX += forceX * seconds;
				speedY += forceY * seconds;
				pushX += speedX * seconds;
				pushY += speedY * seconds;
				push[pair] = pushX;
				push[pair + 1] = pushY;
				speed[pair] = speedX;
				speed[pair + 1] = speedY;

				// White light, until something bends it: then its colour is where it was bent to.
				const bent = Math.min(1, Math.hypot(pushX, pushY) / 34);
				const angle = (pushX / (Math.hypot(pushX, pushY) || 1)) * 0.5 + 0.5;
				const [r, g, b] = COLOURS[Math.round(angle * 64)] ?? [1, 1, 1];
				const white = (0.5 + noise(index, 4) * 0.5) * (0.42 + settled * 0.58);
				const level = white * (1 - bent);
				data[at] = x + pushX;
				data[at + 1] = y + pushY;
				data[at + 2] = speedX * STREAK;
				data[at + 3] = speedY * STREAK;
				data[at + 4] = level + r * bent * 1.5;
				data[at + 5] = level + g * bent * 1.5;
				data[at + 6] = level * 0.98 + b * bent * 1.5;
				data[at + 7] = 1.7 + noise(index, 5) * 0.9;
			}
		},
	};
};
