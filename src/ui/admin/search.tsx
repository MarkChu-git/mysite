import * as stylex from "@stylexjs/stylex";
import { barY, defineChart } from "@tanstack/charts";
import { Chart } from "@tanstack/charts/react";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { google, pageCheck, RefusedError, search, type View } from "#/client/admin.ts";
import { sharesOf, type Crawler, type Tone } from "#/domain/admin.ts";
import type { Check, CheckName, Google, Hit, Report, SearchDay, Sitemap } from "#/domain/seo.ts";

import { color } from "../tokens.stylex.ts";
import { Facts, Grid, Loaded, Nothing, Panel, Shares, Table, type Columns } from "./kit.tsx";
import { formatCount, formatPercent, formatRobot, formatTime } from "./words.ts";

const LIGHT = "#ffb35c";

const Bars = ({
	days,
	value,
	name,
}: {
	readonly days: readonly SearchDay[];
	readonly value: "clicks" | "impressions";
	readonly name: string;
}) => {
	const definition = useMemo(() => {
		const rows = days.map((day) => ({ at: formatTime(day.at), 次数: day[value] }));
		const every = Math.max(1, Math.ceil(rows.length / 5));
		return defineChart({
			marks: [barY(rows, { x: "at", y: "次数", fill: LIGHT, inset: 1, maxThickness: 28 })],
			scales: {
				x: {
					scale: scaleBand,
					axis: {
						ticks: { values: rows.filter((_, index) => index % every === 0).map(({ at }) => at) },
					},
				},
				y: { scale: scaleLinear, nice: true, grid: true },
			},
			tooltip,
		});
	}, [days, value]);
	return (
		<figure {...stylex.props(styles.figure)}>
			<figcaption {...stylex.props(styles.note)}>{name}</figcaption>
			<Chart definition={definition} height={180} ariaLabel={`每天的${name}`} />
		</figure>
	);
};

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

const SITEMAPS: Columns<Sitemap> = [
	{ accessorKey: "url", header: "站点地图" },
	{
		accessorKey: "read",
		header: "Google 上次读取",
		cell: ({ row }) => (row.original.isPending ? "还没处理" : formatTime(row.original.read)),
	},
	{ accessorKey: "pages", header: "网址" },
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
	const { total, days, unfinished, queries, pages, sitemaps } = data;
	const note = "数据来自 Search Console，按加州时间算天，会晚两三天";
	return (
		<Grid>
			<Panel
				title="Google 搜索"
				note={unfinished === "" ? note : `${note}，${formatTime(unfinished)} 起的数字还会变`}
				isWide
			>
				<Facts
					facts={[
						{ name: "点击", value: formatCount(total.clicks), note: "从搜索结果点进来" },
						{ name: "展示", value: formatCount(total.impressions), note: "出现在搜索结果里" },
						{ name: "点击率", value: formatPercent(total.ctr) },
						{
							name: "平均排名",
							value: total.impressions === 0 ? "—" : total.position.toFixed(1),
							note: "1 是第一位",
						},
					]}
				/>
				{days.length === 0 ? (
					<Nothing />
				) : (
					<div {...stylex.props(styles.charts)}>
						<Bars days={days} value="clicks" name="点击" />
						<Bars days={days} value="impressions" name="展示" />
					</div>
				)}
			</Panel>
			<Panel title="大家搜什么" note="搜的人太少的词，Google 不会给">
				<Table columns={QUERIES} rows={queries} label="搜索词" />
			</Panel>
			<Panel title="搜到了哪些页面">
				<Table columns={PAGES} rows={pages} label="搜索结果里的页面" />
			</Panel>
			<Panel title="交给 Google 的站点地图" isWide>
				<Table columns={SITEMAPS} rows={sitemaps} label="站点地图" />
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
	<Panel
		title="接上 Google Search Console"
		note="接上以后，这里能看到大家搜什么词、排第几、点了多少次"
		isWide
	>
		<ol {...stylex.props(styles.steps)}>
			<li>
				打开 <Out to="https://console.cloud.google.com/projectcreate">Google Cloud</Out>
				，新建一个项目，用现成的也行
			</li>
			<li>
				在这个项目里启用{" "}
				<Out to="https://console.cloud.google.com/apis/library/searchconsole.googleapis.com">
					Google Search Console API
				</Out>
			</li>
			<li>
				新建一个
				<Out to="https://console.cloud.google.com/iam-admin/serviceaccounts">服务账号</Out>
				，不用给它任何角色，记下它的邮箱
			</li>
			<li>点进这个服务账号，在“密钥”里新建一个 JSON 密钥，会下载一个文件</li>
			<li>
				打开 <Out to="https://search.google.com/search-console/users">Search Console</Out>
				，选 markos.cat 这个网域，在“设置 → 用户和权限”里添加那个邮箱，权限选“受限”就够
			</li>
			<li>
				在{" "}
				<Out to="https://dash.cloudflare.com/?to=/:account/workers/services/view/mysite/production/settings">
					Cloudflare
				</Out>{" "}
				里打开 mysite 的“设置 → 变量和机密”，添加一个密钥，名字是{" "}
				<code>GOOGLE_SERVICE_ACCOUNT</code>，值是那个 JSON 文件的全部内容
			</li>
			<li>回来刷新这一页，再把下载的文件删掉。密钥只放在 Cloudflare，别发给任何人</li>
		</ol>
	</Panel>
);

const FAILED =
	"Google 没有给数据。刚接上的话，看看 API 有没有启用，服务账号的邮箱有没有加进 Search Console。具体原因在 Worker 的日志里";

const Rankings = ({ view }: { readonly view: View }) => {
	const { data, error, isPlaceholderData } = useQuery(google(view));
	const status = error instanceof RefusedError ? error.status : 0;
	if (status === 503) {
		return <Setup />;
	}
	const reason = status === 502 ? FAILED : "没有取到数据，刷新再试";
	if (data === undefined) {
		return (
			<Panel title="Google 搜索" isWide>
				<p role="status" {...stylex.props(styles.note)}>
					{error === null ? "正在取数据" : reason}
				</p>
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
					下面是之前的数据：{reason}
				</p>
			)}
			<Results data={data} />
		</div>
	);
};

const CHECKS: Readonly<Record<CheckName, readonly [name: string, advice: string]>> = {
	status: ["能打开", "要返回 200"],
	index: ["允许收录", "页面写了 noindex，搜索引擎不会收录"],
	robots: ["robots.txt 放行", "robots.txt 挡住了 Google，或者读不出来"],
	sitemap: ["在站点地图里", "sitemap.xml 里没有这一页，或者读不出来"],
	title: ["标题", "要有标题，宽度在 10 到 60 之间，一个汉字算 2"],
	description: ["描述", "要有描述，宽度在 50 到 160 之间，一个汉字算 2"],
	heading: ["大标题", "一页要有一个 h1，也只要一个"],
	canonical: ["规范网址", "canonical 要指向这一页自己"],
	alternates: ["中英文互相指向", "两个页面的 hreflang 都要写上自己和对方，再加一个 x-default"],
	image: ["分享图片", "要有 og:image，写完整的 https 地址"],
	data: ["结构化数据", "要有 JSON-LD，每一段都能解析，也写了 @type"],
};
const VERDICTS: Readonly<Record<Tone, string>> = {
	good: "没问题",
	fair: "可以更好",
	poor: "有问题",
};

/** A number says something only when it is not 200. */
const isTelling = ({ tone, found }: Check): boolean =>
	found !== "" && !(tone === "good" && found === "200");

const Checked = ({ check }: { readonly check: Check }) => {
	const { name, tone, found } = check;
	const [title, advice] = CHECKS[name];
	return (
		<li {...stylex.props(styles.check)}>
			<span>{title}</span>
			<span {...stylex.props(styles.verdict, tones[tone])}>{VERDICTS[tone]}</span>
			{tone !== "good" && <p {...stylex.props(styles.note, styles.full)}>{advice}</p>}
			{isTelling(check) && <p {...stylex.props(styles.note, styles.full)}>{found}</p>}
		</li>
	);
};

const Checks = ({ reports }: { readonly reports: readonly Report[] }) =>
	reports.map(({ url, checks }) => {
		const bad = checks.filter(({ tone }) => tone !== "good").length;
		return (
			<Panel
				key={url}
				title={url}
				note={bad === 0 ? `${checks.length} 项都没问题` : `${checks.length} 项里有 ${bad} 项要看看`}
			>
				<ul {...stylex.props(styles.checks)}>
					{checks.map((check) => (
						<Checked key={check.name} check={check} />
					))}
				</ul>
			</Panel>
		);
	});

const SelfCheck = () => {
	const { data, isError, isFetching, refetch } = useQuery(pageCheck);
	return (
		<Grid>
			<Panel title="首页自查" note="像搜索引擎那样读一遍中英文首页，看该有的有没有" isWide>
				<button
					type="button"
					disabled={isFetching}
					onClick={() => void refetch()}
					{...stylex.props(styles.button)}
				>
					{isFetching ? "正在检查" : "再查一次"}
				</button>
				{isError && <Nothing>页面没有取到，再查一次试试</Nothing>}
			</Panel>
			{data !== undefined && <Checks reports={data} />}
		</Grid>
	);
};

const CRAWLERS: Columns<Crawler> = [
	{ accessorKey: "name", header: "爬虫" },
	{ accessorKey: "kind", header: "类型", cell: ({ row }) => formatRobot(row.original.kind) },
	{ accessorKey: "count", header: "次数", cell: ({ row }) => formatCount(row.original.count) },
	{ accessorKey: "last", header: "最近", cell: ({ row }) => formatTime(row.original.last) },
	{
		id: "pages",
		accessorFn: ({ pages }) => pages.length,
		header: "读过的地址",
		cell: ({ row }) => `${formatCount(row.original.pages.length)} 个`,
	},
];

const Crawlers = ({ crawlers }: { readonly crawlers: readonly Crawler[] }) => {
	const [name, setName] = useState<string>();
	const one = crawlers.find((crawler) => crawler.name === name);
	return one === undefined ? (
		<Panel title={`爬虫（${crawlers.length} 种）`} note="点一行，看它读过哪些地址" isWide>
			<Table
				columns={CRAWLERS}
				rows={crawlers}
				label="爬虫"
				onPick={(crawler) => {
					setName(crawler.name);
				}}
			/>
		</Panel>
	) : (
		<Panel title={`${one.name} 读过的地址`} isWide>
			<button
				type="button"
				onClick={() => {
					setName(undefined);
				}}
				{...stylex.props(styles.back)}
			>
				回到全部爬虫
			</button>
			<ul {...stylex.props(styles.pages)}>
				{one.pages.map((page) => (
					<li key={page}>{page}</li>
				))}
			</ul>
		</Panel>
	);
};

export const SearchPage = ({ view }: { readonly view: View }) => {
	const query = useQuery(search(view));
	return (
		<div {...stylex.props(styles.page)}>
			<Rankings view={view} />
			<SelfCheck />
			<Loaded query={query}>
				{({ crawlers, engines }) => (
					<Grid>
						<Panel title="从哪个搜索引擎来" note="打开页面的次数">
							<Shares shares={engines} />
						</Panel>
						<Panel title="来的是哪类爬虫" note="请求次数，只算 Cloudflare 认得的">
							<Shares
								shares={sharesOf(crawlers.map(({ kind, count }) => ({ name: kind, count })))}
								nameOf={formatRobot}
							/>
						</Panel>
						<Crawlers crawlers={crawlers} />
					</Grid>
				)}
			</Loaded>
		</div>
	);
};

const NARROW = "@media (max-width: 760px)";

const tones = stylex.create({
	good: { color: "#8fd694" },
	fair: { color: "#ffc37a" },
	poor: { color: "#ff8a80" },
});

const styles = stylex.create({
	page: { display: "grid", gap: "1rem", minWidth: 0 },
	// These numbers belong to what was chosen before.
	old: { opacity: 0.35 },
	charts: {
		display: "grid",
		gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", [NARROW]: "minmax(0, 1fr)" },
		gap: "1rem 1.5rem",
	},
	figure: { display: "grid", gap: "0.5rem", minWidth: 0 },
	note: { fontSize: "0.8125rem", lineHeight: 1.5, color: color.quiet, overflowWrap: "anywhere" },
	steps: {
		display: "grid",
		gap: "0.625rem",
		maxWidth: "44rem",
		paddingInlineStart: "1.5rem",
		listStyleType: "decimal",
		lineHeight: 1.6,
	},
	link: { textDecorationLine: "underline", textUnderlineOffset: 3 },
	checks: { display: "grid" },
	check: {
		display: "grid",
		gridTemplateColumns: "minmax(0, 1fr) auto",
		gap: "0.125rem 1rem",
		paddingBlock: "0.625rem",
		borderTopWidth: 1,
		borderTopStyle: "solid",
		borderTopColor: color.faint,
		fontSize: "0.875rem",
	},
	verdict: { fontWeight: 560 },
	full: { gridColumn: "1 / -1" },
	button: {
		justifySelf: "start",
		minHeight: "2.25rem",
		paddingInline: "0.875rem",
		borderRadius: 9,
		fontSize: "0.875rem",
		backgroundColor: color.line,
	},
	back: {
		justifySelf: "start",
		color: { default: color.quiet, ":hover": color.text },
		minHeight: "2rem",
	},
	pages: {
		display: "grid",
		gap: "0.375rem",
		maxHeight: "36rem",
		overflowY: "auto",
		fontSize: "0.875rem",
		overflowWrap: "anywhere",
	},
});
