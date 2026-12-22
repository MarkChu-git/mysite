/** Visible light as this site uses it: whole nanometres, grouped into bins for drawing. */

export const NM_MIN = 380;
export const NM_MAX = 700;
export const BIN_NM = 5;
export const BIN_COUNT = (NM_MAX - NM_MIN) / BIN_NM;

export const isWavelength = (value: unknown): value is number =>
	Number.isInteger(value) && Number(value) >= NM_MIN && Number(value) <= NM_MAX;

export const clampWavelength = (value: number): number =>
	Number.isNaN(value) ? NM_MIN : Math.min(NM_MAX, Math.max(NM_MIN, Math.round(value)));

/** The last bin also holds {@link NM_MAX}, so every wavelength has a bin. */
export const binOf = (nm: number): number =>
	Math.min(BIN_COUNT - 1, Math.floor((nm - NM_MIN) / BIN_NM));

export const toBins = (
	counts: readonly { readonly nm: number; readonly count: number }[],
): readonly number[] => {
	const bins = Array.from({ length: BIN_COUNT }, () => 0);
	for (const { nm, count } of counts) {
		const bin = binOf(nm);
		bins[bin] = (bins[bin] ?? 0) + count;
	}
	return bins;
};

const lobe = (x: number, mean: number, below: number, above: number): number => {
	const t = Math.max((mean - x) * below, (x - mean) * above);
	return Math.exp(-0.5 * t * t);
};

/**
 * The CIE 1931 observer as a sum of Gaussian lobes.
 *
 * Wyman, Sloan and Shirley, "Simple Analytic Approximations to the CIE XYZ Color Matching
 * Functions", JCGT 2013.
 */
export const toXyz = (nm: number): readonly [number, number, number] => [
	0.362 * lobe(nm, 442, 0.0624, 0.0374) +
		1.056 * lobe(nm, 599.8, 0.0264, 0.0323) -
		0.065 * lobe(nm, 501.1, 0.049, 0.0382),
	0.821 * lobe(nm, 568.8, 0.0213, 0.0247) + 0.286 * lobe(nm, 530.9, 0.0613, 0.0322),
	1.217 * lobe(nm, 437, 0.0845, 0.0278) + 0.681 * lobe(nm, 459, 0.0385, 0.0725),
];

/**
 * The colour of one wavelength for a screen, as a CSS colour.
 *
 * No screen can show a single wavelength, so what lies outside sRGB is moved towards white until it
 * fits, and all of them are shown at full strength so that both ends of the spectrum stay visible.
 */
export const toRgb = (nm: number): readonly [number, number, number] => {
	const [x, y, z] = toXyz(nm);
	const linear = [
		3.2406 * x - 1.5372 * y - 0.4986 * z,
		-0.9689 * x + 1.8758 * y + 0.0415 * z,
		0.0557 * x - 0.204 * y + 1.057 * z,
	];
	const lift = -Math.min(0, ...linear) * 0.72;
	const raised = linear.map((channel) => Math.max(0, channel + lift));
	const peak = Math.max(...raised);
	const [r = 0, g = 0, b = 0] = raised.map((channel) => (channel / peak) ** (1 / 2.2));
	return [r, g, b];
};

export const toCss = (nm: number): string =>
	`rgb(${toRgb(nm)
		.map((channel) => Math.round(channel * 255))
		.join(" ")})`;
