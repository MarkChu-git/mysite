import { getLocale } from "#/paraglide/runtime.js";

/** To make a formatter takes far longer than to use it, so there is one for each language. */
const once = <F>(make: (locale: string) => F) => {
	const made = new Map<string, F>();
	return (): F => {
		const locale = getLocale();
		const known = made.get(locale) ?? make(locale);
		made.set(locale, known);
		return known;
	};
};

const utc = (options: Intl.DateTimeFormatOptions) => {
	const formatter = once(
		(locale) => new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }),
	);
	return (date: string) => formatter().format(new Date(date));
};

export const formatMonth = utc({ month: "short", year: "numeric" });
export const formatMonthName = utc({ month: "short" });
const day = utc({ day: "numeric", month: "long", year: "numeric" });
/** Without a place to break a line. */
export const formatDay = (date: string): string => day(date).replaceAll(" ", "\u00A0");
const number = once((locale) => new Intl.NumberFormat(locale));
export const formatNumber = (value: number): string => number().format(value);
