import * as stylex from "@stylexjs/stylex";
import { useQuery } from "@tanstack/react-query";
import { Check, TriangleAlert, X } from "lucide-react";
import { useMemo, useState } from "react";

import { google, pageCheck, RefusedError, search, type View } from "#/client/admin.ts";
import { layersOf, type Crawler, type Layer } from "#/domain/admin.ts";
import type { CheckName, Google, Hit, Report, SearchDay, Sitemap } from "#/domain/seo.ts";

import { Ring, Stacked } from "./chart.tsx";
import { HUES, TONES } from "./hues.ts";
import { NamedIcon } from "./icons.tsx";
import {
	Badge,
	Bones,
	Drawer,
	Facts,
	Grid,
	Loaded,
	Nothing,
	Panel,
	Shares,
	Table,
	Tagged,
	type Columns,
} from "./kit.tsx";
import { useLast } from "./last.ts";
import { look } from "./look.stylex.ts";
import { Tiles, type Metric } from "./tiles.tsx";
import { formatCount, formatPercent, formatRobot, formatTime } from "./words.ts";

const hitColumns = (header: string): Columns<Hit> => [
	{ accessorKey: "name", header },
	{ accessorKey: "clicks", header: "点击", cell: ({ row }) => formatCount(row.original.clicks) },
	{
		accessorKey: "impressions",
		header: "展示",
		cell: ({ row }) => formatCount(row.original.impressions),
	},
	{ accessorKey: "ctr", header: "点击率", cell: ({ row }) => formatPercent(row.original.ctr) },
	{
		accessorKey: "position",
		header: "平均排名",
		cell: ({ row }) => row.original.position.toFixed(1),
	},
];
const QUERIES = hitColumns("搜索词");
const PAGES = hitColumns("页面");
const NUMBERS = ["clicks", "impressions", "ctr", "position"];
const COUNTS = ["pages", "errors", "warnings"];

const SITEMAPS: Columns<Sitemap> = [
	{ accessorKey: "url", header: "URL" },
	{
		accessorKey: "read",
		header: "上次抓取",
		cell: ({ row }) => (row.original.isPending ? "处理中" : formatTime(row.original.read)),
	},
	{ accessorKey: "pages", header: "已发现 URL" },
	{
		accessorKey: "errors",
		header: "错误",
		cell: ({ row }) => (
			<span {...stylex.props(row.original.errors > 0 && tones.poor)}>{row.original.errors}</span>
		),
	},
	{ accessorKey: "warnings", header: "警告" },
];

const Results = ({ data }: { readonly data: Google }) => {
	const { total, days, queries, pages, sitemaps } = data;
	const metrics = useMemo((): readonly Metric[] => {
		const of = (value: (day: SearchDay) => number) =>
			days.map((day) => ({ at: day.at, value: value(day) }));
		return [
			{ name: "点击次数", value: formatCount(total.clicks), moments: of(({ clicks }) => clicks) },
			{
				name: "展示次数",
				value: formatCount(total.impressions),
				moments: of(({ impressions }) => impressions),
			},
			{
				name: "点击率",
				value: formatPercent(total.ctr),
				moments: of(({ clicks, impressions }) => clicks / Math.max(1, impressions)),
				format: formatPercent,
			},
		];
	}, [days, total]);
	return (
		<Grid>
			<Tiles metrics={metrics} />
			<Panel
				title="搜索词"
				isFlush
				tools={total.impressions > 0 && <Badge>平均排名 {total.position.toFixed(1)}</Badge>}
			>
				<Table columns={QUERIES} rows={queries} label="搜索词" ends={NUMBERS} />
			</Panel>
			<Panel title="搜索结果页面" isFlush>
				<Table columns={PAGES} rows={pages} label="搜索结果页面" ends={NUMBERS} />
			</Panel>
			<Panel title="站点地图" isWide isFlush>
				<Table columns={SITEMAPS} rows={sitemaps} label="站点地图" ends={COUNTS} />
			</Panel>
		</Grid>
	);
};

const Out = ({ to, children }: { readonly to: string; readonly children: string }) => (
	<a href={to} target="_blank" rel="noreferrer" {...stylex.props(styles.link)}>
		{children}
	</a>
);

const Setup = () => (
	<Panel title="连接 Google Search Console" isWide>
		<ol {...stylex.props(styles.steps)}>
			<li>
				启用{" "}
				<Out to="https://console.cloud.google.com/apis/library/searchconsole.googleapis.com">
					Search Console API
				</Out>
			</li>
			<li>
				创建
				<Out to="https://console.cloud.google.com/iam-admin/serviceaccounts">服务账号</Out>
				，下载 JSON 密钥
			</li>
			<li>
				在 <Out to="https://search.google.com/search-console/users">Search Console</Out>{" "}
				添加服务账号邮箱为用户
			</li>
			<li>
				将 JSON 存入{" "}
				<Out to="https://dash.cloudflare.com/?to=/:account/workers/services/view/mysite/production/settings">
					Cloudflare
				</Out>
				，名称 <code>GOOGLE_SERVICE_ACCOUNT</code>
			</li>
		</ol>
	</Panel>
);

const FAILED = "Google API 请求失败，请检查 API 启用状态与服务账号权限";

const Rankings = ({ view }: { readonly view: View }) => {
	const { data, error, isPlaceholderData } = useQuery(google(view));
	const status = error instanceof RefusedError ? error.status : 0;
	if (status === 503) {
		return <Setup />;
	}
	const reason = status === 502 ? FAILED : "数据加载失败，请刷新重试";
	if (data === undefined) {
		return error === null ? (
			<Bones />
		) : (
			<Panel title="Google" isWide>
				<Nothing>{reason}</Nothing>
			</Panel>
		);
	}
	return (
		<div
			aria-busy={isPlaceholderData}
			{...stylex.props(styles.page, isPlaceholderData && styles.old)}
		>
			{error !== null && (
				<p role="alert" {...stylex.props(tones.fair)}>
					数据未更新：{reason}
				</p>
			)}
			<Results data={data} />
		</div>
	);
};

const CHECKS: Readonly<Record<CheckName, readonly [name: string, rule: string]>> = {
	status: ["HTTP 状态", "应返回 200"],
	index: ["可索引", "页面设置了 noindex"],
	robots: ["robots.txt", "Googlebot 被禁止抓取，或文件不可读"],
	sitemap: ["站点地图", "sitemap.xml 未收录该页面，或文件不可读"],
	title: ["标题", "宽度应为 10–60，汉字计 2"],
	description: ["描述", "宽度应为 50–160，汉字计 2"],
	heading: ["H1", "应有且仅有一个"],
	canonical: ["Canonical", "应指向当前页面"],
	alternates: ["Hreflang", "各语言版本应互相指向，并包含 x-default"],
	image: ["OG 图片", "应为完整的 https 地址"],
	data: ["结构化数据", "应为有效的 JSON-LD，并包含 @type"],
};
const CHECK_ICONS = { good: Check, fair: TriangleAlert, poor: X } as const;
const CHECK_STATES = { good: "通过", fair: "警告", poor: "未通过" } as const;

const Audit = ({ report: { url, checks } }: { readonly report: Report }) => {
	const passed = checks.filter(({ tone }) => tone === "good").length;
	const bad = checks.filter(({ tone }) => tone !== "good");
	const hue = TONES[bad[0]?.tone ?? "good"];
	return (
		<Panel>
			<div {...stylex.props(styles.audit)}>
				<Ring part={passed} whole={checks.length} hue={hue} />
				<div {...stylex.props(styles.found)}>
					<h2 {...stylex.props(styles.url)}>{url}</h2>
					<ul {...stylex.props(styles.checks)}>
						{checks.map(({ name, tone }) => {
							const Sign = CHECK_ICONS[tone];
							return (
								<li key={name} {...stylex.props(styles.check)}>
									<Sign
										aria-label={CHECK_STATES[tone]}
										size={13}
										strokeWidth={2.5}
										{...stylex.props(tones[tone])}
									/>
									{CHECKS[name][0]}
								</li>
							);
						})}
					</ul>
				</div>
			</div>
			{bad.length > 0 && (
				<ul {...stylex.props(styles.faults)}>
					{bad.map(({ name, tone, found }) => (
						<li key={name} {...stylex.props(styles.fault)}>
							<span {...stylex.props(tones[tone])}>{CHECKS[name][0]}</span>
							<span>{CHECKS[name][1]}</span>
							{found !== "" && <code {...stylex.props(styles.code)}>{found}</code>}
						</li>
					))}
				</ul>
			)}
		</Panel>
	);
};

const Audits = () => {
	const { data, isError } = useQuery(pageCheck);
	return data === undefined ? (
		isError && (
			<Panel title="页面检查">
				<Nothing>页面加载失败，请刷新重试</Nothing>
			</Panel>
		)
	) : (
		<Grid>
			{data.map((report) => (
				<Audit key={report.url} report={report} />
			))}
		</Grid>
	);
};

const CRAWLERS: Columns<Crawler> = [
	{
		accessorKey: "name",
		header: "名称",
		cell: ({ row }) => (
			<Tagged icon={<NamedIcon name={row.original.name} />}>{row.original.name}</Tagged>
		),
	},
	{
		accessorKey: "kind",
		header: "类型",
		cell: ({ row }) => <Badge>{formatRobot(row.original.kind)}</Badge>,
	},
	{
		id: "pages",
		accessorFn: ({ pages }) => pages.length,
		header: "抓取 URL",
		cell: ({ row }) => formatCount(row.original.pages.length),
	},
	{ accessorKey: "count", header: "请求数", cell: ({ row }) => formatCount(row.original.count) },
	{ accessorKey: "last", header: "最近抓取", cell: ({ row }) => formatTime(row.original.last) },
];

/** A kind keeps its colour, however many others there are. */
const KIND_HUES: readonly (readonly [kind: string, hue: string])[] = [
	["Search Engine Crawler", HUES.blue],
	["AI Crawler", HUES.orange],
	["AI Search", HUES.aqua],
	["AI Assistant", HUES.yellow],
	["Search Engine Optimization", HUES.magenta],
];
const OTHER = "其他";

const Crawls = ({ crawls }: { readonly crawls: readonly Layer[] }) => {
	const [layers, parts] = useMemo(() => {
		const known = new Set(KIND_HUES.map(([kind]) => kind));
		const rows = crawls.map((row) => (known.has(row.name) ? row : { ...row, name: OTHER }));
		const moments = [...new Set(rows.map(({ at }) => at))];
		const names = [...known, OTHER].filter((name) =>
			rows.some((row) => row.name === name && row.count > 0),
		);
		const hues = new Map(KIND_HUES);
		return [
			layersOf(moments, names, rows),
			names.map((name) => ({ name, label: formatRobot(name), hue: hues.get(name) ?? HUES.gray })),
		];
	}, [crawls]);
	return parts.length === 0 ? (
		<Nothing />
	) : (
		<Stacked layers={layers} parts={parts} name="爬虫请求" />
	);
};

const Crawlers = ({ crawlers }: { readonly crawlers: readonly Crawler[] }) => {
	const [name, setName] = useState<string>();
	const one = crawlers.find((crawler) => crawler.name === name);
	const last = useLast(one);
	return (
		<Panel title="爬虫明细" count={String(crawlers.length)} isWide isFlush>
			<Table
				columns={CRAWLERS}
				rows={crawlers}
				label="爬虫明细"
				ends={["pages", "count", "last"]}
				onPick={(crawler) => {
					setName(crawler.name);
				}}
			/>
			{last !== undefined && (
				<Drawer
					title={<Tagged icon={<NamedIcon name={last.name} />}>{last.name}</Tagged>}
					label={`爬虫 ${last.name}`}
					isOpen={one !== undefined}
					onClose={() => {
						setName(undefined);
					}}
				>
					<Facts
						facts={[
							["类型", <Badge key="kind">{formatRobot(last.kind)}</Badge>],
							["请求数", formatCount(last.count)],
							["最近抓取", formatTime(last.last)],
						]}
					/>
					<ul {...stylex.props(styles.pages)}>
						{last.pages.map((page) => (
							<li key={page} {...stylex.props(styles.path)}>
								{page}
							</li>
						))}
					</ul>
				</Drawer>
			)}
		</Panel>
	);
};

export const SearchPage = ({ view }: { readonly view: View }) => {
	const query = useQuery(search(view));
	return (
		<div {...stylex.props(styles.page)}>
			<Audits />
			<Loaded query={query}>
				{({ crawlers, crawls, engines }) => (
					<Grid>
						<Panel title="爬虫请求">
							<Crawls crawls={crawls} />
						</Panel>
						<Panel title="搜索引擎来源">
							<Shares shares={engines} Sign={NamedIcon} />
						</Panel>
						<Crawlers crawlers={crawlers} />
					</Grid>
				)}
			</Loaded>
			<Rankings view={view} />
		</div>
	);
};

const tones = stylex.create({
	good: { color: look.good },
	fair: { color: look.fair },
	poor: { color: look.poor },
});

const styles = stylex.create({
	page: { display: "grid", gap: 16, minWidth: 0 },
	// These numbers belong to what was chosen before.
	old: { opacity: 0.35 },
	steps: { display: "grid", gap: 8, paddingInlineStart: 20, listStyleType: "decimal" },
	link: { color: look.text, textDecorationLine: "underline", textUnderlineOffset: 3 },
	audit: { display: "flex", alignItems: "center", gap: 20 },
	found: { display: "grid", gap: 10, minWidth: 0 },
	url: { fontSize: 14, fontWeight: 500, color: look.text },
	checks: { display: "flex", flexWrap: "wrap", gap: "6px 14px" },
	check: { display: "flex", alignItems: "center", gap: 5, fontSize: 12 },
	faults: { display: "grid", marginTop: 16 },
	fault: {
		display: "grid",
		gridTemplateColumns: "88px minmax(0, 1fr)",
		gap: "2px 12px",
		paddingBlock: 8,
		borderTopWidth: 1,
		borderTopStyle: "solid",
		borderTopColor: look.line,
	},
	code: { gridColumn: 2, fontSize: 12, color: look.quiet, overflowWrap: "anywhere" },
	pages: { borderTopWidth: 1, borderTopStyle: "solid", borderTopColor: look.line },
	path: {
		paddingBlock: 8,
		paddingInline: 16,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: look.line,
		overflowWrap: "anywhere",
	},
});
