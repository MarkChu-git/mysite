import { getLocale } from "#/paraglide/runtime.js";

const utc = (options: Intl.DateTimeFormatOptions) => (date: string) =>
	new Intl.DateTimeFormat(getLocale(), { ...options, timeZone: "UTC" }).format(new Date(date));

export const formatMonth = utc({ month: "short", year: "numeric" });
export const formatMonthName = utc({ month: "short" });
const day = utc({ day: "numeric", month: "long", year: "numeric" });
/** Without a place to break a line. */
export const formatDay = (date: string): string => day(date).replaceAll(" ", "\u00A0");
export const formatNumber = (value: number): string =>
	new Intl.NumberFormat(getLocale()).format(value);
