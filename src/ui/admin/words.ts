/** How the admin pages write numbers, times and names. They are only in Chinese. */
const LOCALE = "zh-CN";

const number = new Intl.NumberFormat(LOCALE);
export const formatCount = (value: number): string => number.format(Math.round(value));

const percent = new Intl.NumberFormat(LOCALE, { style: "percent", maximumFractionDigits: 2 });
export const formatPercent = (value: number): string => percent.format(value);

const UNITS = ["B", "KB", "MB", "GB", "TB"] as const;
export const formatBytes = (bytes: number): string => {
	const power =
		bytes < 1 ? 0 : Math.min(UNITS.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
	return `${(bytes / 1024 ** power).toFixed(power === 0 ? 0 : 1)} ${UNITS[power] ?? "B"}`;
};

export const formatMs = (ms: number): string =>
	ms >= 1000 ? `${(ms / 1000).toFixed(2)} 秒` : `${Math.round(ms)} 毫秒`;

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
	desktop: "电脑",
	mobile: "手机",
	tablet: "平板",
};
export const formatDevice = (device: string): string => DEVICES[device] ?? "未知";

const ROBOTS: Readonly<Record<string, string>> = {
	"Search Engine Crawler": "搜索引擎",
	"AI Crawler": "AI 爬虫",
	"AI Search": "AI 搜索",
	"AI Assistant": "AI 助手",
	"Search Engine Optimization": "SEO 工具",
	"Monitoring & Analytics": "监控",
	"Page Preview": "链接预览",
	"Feed Fetcher": "订阅阅读器",
	Security: "安全扫描",
};
export const formatRobot = (kind: string): string => ROBOTS[kind] ?? kind;
