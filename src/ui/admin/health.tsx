import * as stylex from "@stylexjs/stylex";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { health, type View } from "#/client/admin.ts";
import {
	alertsOf,
	failuresOf,
	toneOf,
	type Alert,
	type Broken,
	type Cause,
	type Failure,
	type Metric,
	type Speed,
	type Worker,
} from "#/domain/admin.ts";

import { color } from "../tokens.stylex.ts";
import {
	Facts,
	Grid,
	Loaded,
	Nothing,
	Panel,
	Shares,
	Table,
	type Columns,
	type FactProps,
} from "./kit.tsx";
import { formatCount, formatMs, formatPercent } from "./words.ts";

const METRICS: Readonly<Record<Metric, string>> = {
	lcp: "LCP",
	inp: "INP",
	cls: "CLS",
	fcp: "FCP",
	ttfb: "TTFB",
};
const METRIC_ORDER = ["lcp", "inp", "cls", "fcp", "ttfb"] as const;

const formatMetric = (metric: Metric, value: number): string =>
	toneOf(metric, value) === undefined ? "—" : metric === "cls" ? value.toFixed(2) : formatMs(value);

const WORKERS: Readonly<Record<string, string>> = { mysite: "主站", blog: "博客" };
const formatWorker = (name: string): string => WORKERS[name] ?? name;

/** What is known, and nothing about whom it hurt: a worker also runs when nobody visits. */
const wordsOf = (alert: Alert): readonly [size: string, what: string] => {
	switch (alert.kind) {
		case "worker": {
			return [
				`${formatCount(alert.count)} 次`,
				`${formatWorker(alert.name)} Worker 报错，占 ${formatPercent(alert.rate)}`,
			];
		}
		case "server": {
			return [`${formatCount(alert.count)} 次`, `${alert.name}${alert.path} 服务器出错`];
		}
		case "link": {
			return [`${formatCount(alert.count)} 次`, `${alert.name} 返回 ${alert.status}`];
		}
		case "speed": {
			return [
				formatMetric(alert.metric, alert.value),
				`${alert.name} 的 ${METRICS[alert.metric]} 太慢`,
			];
		}
	}
};

const Attention = ({ alerts }: { readonly alerts: readonly Alert[] }) => (
	<Panel title={alerts.length === 0 ? "没有要处理的问题" : `要处理（${alerts.length}）`} isWide>
		{alerts.length > 0 && (
			<ol {...stylex.props(styles.alerts)}>
				{alerts.map((alert) => {
					const [size, what] = wordsOf(alert);
					return (
						<li key={what} {...stylex.props(styles.alert, backs[alert.tone])}>
							<strong {...stylex.props(styles.size, tones[alert.tone])}>{size}</strong>
							<p {...stylex.props(styles.what)}>{what}</p>
						</li>
					);
				})}
			</ol>
		)}
	</Panel>
);

const factOf = (metric: Metric, value: number): FactProps => {
	const fact = {
		name: METRICS[metric],
		value: formatMetric(metric, value),
	};
	const tone = toneOf(metric, value);
	return tone === undefined ? fact : { ...fact, tone };
};

const Speeds = ({ speeds }: { readonly speeds: readonly Speed[] }) =>
	speeds.length === 0 ? (
		<Panel title="打开速度" isWide>
			<Nothing />
		</Panel>
	) : (
		speeds.map((speed) => (
			<Panel key={speed.host} title={speed.host} isWide={speeds.length === 1}>
				<Facts facts={METRIC_ORDER.map((metric) => factOf(metric, speed[metric]))} />
			</Panel>
		))
	);

const rateOf = ({ requests, errors }: Worker): number => errors / Math.max(1, requests);

const WORKER_COLUMNS: Columns<Worker> = [
	{ accessorKey: "name", header: "Worker", cell: ({ row }) => formatWorker(row.original.name) },
	{
		accessorKey: "requests",
		header: "运行次数",
		cell: ({ row }) => formatCount(row.original.requests),
	},
	{ accessorKey: "errors", header: "报错", cell: ({ row }) => formatCount(row.original.errors) },
	{
		id: "rate",
		accessorFn: rateOf,
		header: "出错率",
		cell: ({ row }) => {
			const rate = rateOf(row.original);
			return <span {...stylex.props(rate >= 0.01 && tones.poor)}>{formatPercent(rate)}</span>;
		},
	},
	{
		accessorKey: "cpu",
		header: "CPU",
		cell: ({ row }) => `${row.original.cpu.toFixed(1)} 毫秒`,
	},
];

const STATUSES: Readonly<Record<string, string>> = {
	200: "正常",
	204: "正常，没有内容",
	206: "正常，只取一部分",
	301: "永久跳转",
	302: "临时跳转",
	304: "没有变化",
	307: "临时跳转",
	308: "永久跳转",
	400: "请求有误",
	401: "没有登录",
	403: "拒绝访问",
	404: "找不到",
	405: "方法不对",
	410: "已删除",
	429: "请求太频繁",
	499: "对方先断开",
	500: "服务器出错",
	502: "上游出错",
	503: "暂时不可用",
	522: "连接超时",
};
const formatStatus = (status: string): string => `${status} ${STATUSES[status] ?? ""}`.trim();

const CAUSES: Readonly<Record<Cause, string>> = {
	fault: "该修",
	refusal: "拒绝了请求",
	habit: "浏览器自己找的",
	probe: "扫描",
};

const FAILURES: Columns<Failure> = [
	{ accessorKey: "path", header: "地址" },
	{ accessorKey: "host", header: "网站" },
	{
		accessorKey: "status",
		header: "状态",
		cell: ({ row }) => formatStatus(String(row.original.status)),
	},
	{ accessorKey: "count", header: "次数", cell: ({ row }) => formatCount(row.original.count) },
	{
		accessorKey: "cause",
		header: "怎么回事",
		cell: ({ row }) => {
			const { cause } = row.original;
			return <span {...stylex.props(cause === "fault" && tones.poor)}>{CAUSES[cause]}</span>;
		},
	},
];

const Failures = ({ broken }: { readonly broken: readonly Broken[] }) => {
	const [isAll, setIsAll] = useState(true);
	const rows = useMemo(
		() => failuresOf(broken).filter(({ cause }) => isAll || cause === "fault"),
		[broken, isAll],
	);
	return (
		<Panel title="打不开的地址" isWide>
			<label {...stylex.props(styles.choice)}>
				<input
					type="checkbox"
					checked={isAll}
					onChange={({ target }) => {
						setIsAll(target.checked);
					}}
				/>
				也显示不用管的
			</label>
			<Table columns={FAILURES} rows={rows} label="打不开的地址" />
		</Panel>
	);
};

export const Health = ({ view }: { readonly view: View }) => {
	const query = useQuery(health(view));
	return (
		<Loaded query={query}>
			{(data) => (
				<Grid>
					<Attention alerts={alertsOf(data)} />
					<Speeds speeds={data.speeds} />
					<Panel title="Worker">
						<Table columns={WORKER_COLUMNS} rows={data.workers} label="Worker" />
					</Panel>
					<Panel title="状态码">
						<Shares shares={data.statuses} nameOf={formatStatus} />
					</Panel>
					<Failures broken={data.broken} />
				</Grid>
			)}
		</Loaded>
	);
};

const NARROW = "@media (max-width: 760px)";

const tones = stylex.create({
	fair: { color: "#ffc37a" },
	poor: { color: "#ff8a80" },
});

const backs = stylex.create({
	fair: { backgroundColor: "rgb(255 195 122 / 0.08)" },
	poor: { backgroundColor: "rgb(255 138 128 / 0.12)" },
});

const styles = stylex.create({
	alerts: { display: "grid", gap: "0.5rem" },
	alert: {
		display: "grid",
		gridTemplateColumns: { default: "9rem minmax(0, 1fr)", [NARROW]: "minmax(0, 1fr)" },
		alignItems: "center",
		gap: "0.25rem 1.25rem",
		padding: "0.875rem 1rem",
		borderRadius: 10,
	},
	size: {
		fontSize: "1.5rem",
		fontWeight: 660,
		lineHeight: 1.2,
		fontVariantNumeric: "tabular-nums",
	},
	what: { fontWeight: 620, overflowWrap: "anywhere" },
	note: { fontSize: "0.8125rem", lineHeight: 1.5, color: color.quiet, overflowWrap: "anywhere" },
	choice: { display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.875rem" },
});
