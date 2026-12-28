/** How the admin pages write numbers, times and names. They are only in Chinese. */
const LOCALE = "zh-CN";

const number = new Intl.NumberFormat(LOCALE);
export const formatCount = (value: number): string => number.format(Math.round(value));

const compact = new Intl.NumberFormat(LOCALE, { notation: "compact", maximumFractionDigits: 1 });
/** Short enough for an axis. */
export const formatCompact = (value: number): string =>
	value < 10_000 ? number.format(value) : compact.format(value);

const percent = new Intl.NumberFormat(LOCALE, { style: "percent", maximumFractionDigits: 1 });
export const formatPercent = (value: number): string => percent.format(value);

const UNITS = ["B", "KB", "MB", "GB", "TB"] as const;
export const formatBytes = (bytes: number): string => {
	const power =
		bytes < 1 ? 0 : Math.min(UNITS.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
	return `${(bytes / 1024 ** power).toFixed(power === 0 ? 0 : 1)} ${UNITS[power] ?? "B"}`;
};

export const formatMs = (ms: number): string =>
	ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${Math.round(ms)} ms`;

const hour = new Intl.DateTimeFormat(LOCALE, {
	month: "numeric",
	day: "numeric",
	hour: "2-digit",
	minute: "2-digit",
	hour12: false,
});
const day = new Intl.DateTimeFormat(LOCALE, { month: "numeric", day: "numeric", timeZone: "UTC" });
const second = new Intl.DateTimeFormat(LOCALE, {
	month: "numeric",
	day: "numeric",
	hour: "2-digit",
	minute: "2-digit",
	second: "2-digit",
	hour12: false,
});

/** A moment in the owner's own time zone. A whole day stays the day it is. */
export const formatTime = (at: string): string =>
	at === "" ? "—" : at.length === 10 ? day.format(new Date(at)) : hour.format(new Date(at));
export const formatSecond = (at: string): string => second.format(new Date(at));

const clock = new Intl.DateTimeFormat(LOCALE, {
	hour: "2-digit",
	minute: "2-digit",
	hour12: false,
});
/** The names of an axis leave out the day when there is only one. */
export const formatTick = (at: string): string =>
	at.length === 10 ? day.format(new Date(at)) : clock.format(new Date(at));

const regions = new Intl.DisplayNames(LOCALE, { type: "region" });
export const formatCountry = (code: string): string => {
	if (code === "T1") {
		return "Tor";
	}
	try {
		return /^[A-Z]{2}$/u.test(code) && code !== "XX" ? (regions.of(code) ?? code) : "未知";
	} catch {
		return code;
	}
};

const DEVICES: Readonly<Record<string, string>> = {
	desktop: "桌面端",
	mobile: "移动端",
	tablet: "平板",
};
export const formatDevice = (device: string): string => DEVICES[device] ?? "未知";

const PROGRAMS: Readonly<Record<string, string>> = {
	MacOSX: "macOS",
	ChromeOS: "ChromeOS",
	MobileSafari: "Mobile Safari",
	ChromeMobile: "Chrome Mobile",
	ChromeHeadless: "Headless Chrome",
	ChromeMobileWebview: "Android WebView",
	FirefoxMobile: "Firefox Mobile",
	SamsungInternet: "Samsung Internet",
	GoogleBot: "Googlebot",
	BingBot: "Bingbot",
	Curl: "curl",
	Unknown: "未知",
	"": "未知",
};
/** Browsers and systems, by the names that their makers write. */
export const formatProgram = (name: string): string => PROGRAMS[name] ?? name;

const ROBOTS: Readonly<Record<string, string>> = {
	"Search Engine Crawler": "搜索引擎",
	"AI Crawler": "AI 训练",
	"AI Search": "AI 搜索",
	"AI Assistant": "AI 助手",
	"Search Engine Optimization": "SEO 工具",
	"Monitoring & Analytics": "监测",
	"Page Preview": "链接预览",
	"Feed Fetcher": "RSS",
	Security: "安全扫描",
};
export const formatRobot = (kind: string): string => ROBOTS[kind] ?? kind;
