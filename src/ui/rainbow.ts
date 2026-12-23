import { NM_MAX, NM_MIN, toCss, toXyz } from "#/domain/spectrum.ts";

/** How bright a wavelength looks to the eye, softened so that both ends can still be seen. */
const seen = (nm: number): number => 0.35 + 0.65 * Math.sqrt(Math.min(1, toXyz(nm)[1]));

/** Every wavelength from left to right, fading into the page at both ends. */
export const RAINBOW = `linear-gradient(to right, ${Array.from({ length: 33 }, (_, index) => {
	const nm = NM_MIN + ((NM_MAX - NM_MIN) / 32) * index;
	const strength = Math.min(1, index / 5, (32 - index) / 5) * seen(nm);
	return `color-mix(in srgb, ${toCss(nm)} ${Math.round(strength * 100)}%, #080808)`;
}).join(", ")})`;

/** Light of one colour as it falls on a drawing: softer than the bare line of a spectrum. */
export const glowOf = (nm: number): string => `color-mix(in oklab, ${toCss(nm)} 68%, #fff)`;

/** Where a wavelength is between the two ends, in percent. */
export const across = (nm: number): number => ((nm - NM_MIN) / (NM_MAX - NM_MIN)) * 100;
