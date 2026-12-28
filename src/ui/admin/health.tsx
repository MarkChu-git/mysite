import * as stylex from "@stylexjs/stylex";
import { useQuery } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, TriangleAlert } from "lucide-react";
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

import { Stacked, type Part } from "./chart.tsx";
import { HUES } from "./hues.ts";
import {
	Badge,
	Choice,
	Grid,
	Loaded,
	Nothing,
	Panel,
	StatusBadge,
	Table,
	type Columns,
} from "./kit.tsx";
import { look } from "./look.stylex.ts";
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

const wordsOf = (alert: Alert): readonly [what: string, size: string] => {
	switch (alert.kind) {
		case "worker": {
			return [
				`Worker ${alert.name} 错误率 ${formatPercent(alert.rate)}`,
				`${formatCount(alert.count)} 次`,
			];
		}
		case "server": {
			return [`${alert.name}${alert.path} 返回 5xx`, `${formatCount(alert.count)} 次`];
		}
		case "link": {
			return [`${alert.name} 返回 ${alert.status}`, `${formatCount(alert.count)} 次`];
		}
		case "speed": {
			return [
				`${alert.name} ${METRICS[alert.metric]} 未达标`,
				formatMetric(alert.metric, alert.value),
			];
		}
	}
};

const Alerts = ({ alerts }: { readonly alerts: readonly Alert[] }) =>
	alerts.length === 0 ? (
		<Panel isWide>
			<p {...stylex.props(styles.fine)}>
				<CircleCheck aria-hidden="true" size={16} {...stylex.props(tones.good)} />
				无告警
			</p>
		</Panel>
	) : (
		<Panel title="告警" count={String(alerts.length)} isWide isFlush>
			<ol>
				{alerts.map((alert) => {
					const [what, size] = wordsOf(alert);
					const Sign = alert.tone === "poor" ? CircleAlert : TriangleAlert;
					return (
						<li key={what} {...stylex.props(styles.alert)}>
							<Sign
								aria-label={alert.tone === "poor" ? "严重" : "警告"}
								size={15}
								{...stylex.props(styles.sign, tones[alert.tone])}
							/>
							<span {...stylex.props(styles.what)}>{what}</span>
							<span {...stylex.props(styles.size)}>{size}</span>
						</li>
					);
				})}
			</ol>
		</Panel>
	);

const GRADE_NAMES = ["良好", "待改进", "较差"] as const;
const GRADE_HUES = ["#27b04a", "#fbb315", "#eb5757"] as const;

/** One speed: what three of four visits stay under, and how many visits were how good. */
const Vital = ({ metric, speed }: { readonly metric: Metric; readonly speed: Speed }) => {
	const grades = speed.grades[metric];
	const sum = grades.reduce((all, count) => all + count, 0);
	const tone = toneOf(metric, speed[metric]);
	return (
		<div {...stylex.props(styles.vital)}>
			<dt {...stylex.props(styles.metric)}>{METRICS[metric]}</dt>
			<dd {...stylex.props(styles.reading)}>
				<strong
					{...stylex.props(styles.value, tone !== undefined && tone !== "good" && tones[tone])}
				>
					{formatMetric(metric, speed[metric])}
				</strong>
				<span
					role="img"
					aria-label={GRADE_NAMES.map(
						(name, index) => `${name} ${formatPercent((grades[index] ?? 0) / Math.max(1, sum))}`,
					).join("，")}
					{...stylex.props(styles.grades)}
				>
					{sum > 0 &&
						GRADE_HUES.map((hue, index) => {
							const count = grades[index] ?? 0;
							return (
								count > 0 && (
									<span
										key={hue}
										title={`${GRADE_NAMES[index] ?? ""} ${formatPercent(count / sum)}`}
										{...stylex.props(styles.grade)}
										style={{ flexGrow: count, backgroundColor: hue }}
									/>
								)
							);
						})}
				</span>
			</dd>
		</div>
	);
};

const Speeds = ({ speeds }: { readonly speeds: readonly Speed[] }) =>
	speeds.length === 0 ? (
		<Panel title="Core Web Vitals" isWide>
			<Nothing />
		</Panel>
	) : (
		speeds.map((speed) => (
			<Panel
				key={speed.host}
				title={`Core Web Vitals · ${speed.host}`}
				tools={<Badge>P75</Badge>}
				isWide={speeds.length === 1}
			>
				<dl {...stylex.props(styles.vitals)}>
					{METRIC_ORDER.map((metric) => (
						<Vital key={metric} metric={metric} speed={speed} />
					))}
				</dl>
			</Panel>
		))
	);

const ANSWER_PARTS: readonly Part[] = [
	{ name: "2xx", label: "2xx", hue: HUES.indigo },
	{ name: "3xx", label: "3xx", hue: HUES.gray },
	{ name: "4xx", label: "4xx", hue: HUES.yellow },
	{ name: "5xx", label: "5xx", hue: HUES.red },
];
const RUN_PARTS: readonly Part[] = [
	{ name: "ok", label: "成功", hue: HUES.indigo },
	{ name: "failed", label: "错误", hue: HUES.red },
];

const rateOf = ({ requests, errors }: Worker): number => errors / Math.max(1, requests);

const Runs = ({ worker }: { readonly worker: Worker }) => {
	const rate = rateOf(worker);
	return (
		<Panel
			title={`Worker · ${worker.name}`}
			tools={
				<>
					<Badge tone={rate >= 0.01 ? "poor" : "plain"}>错误率 {formatPercent(rate)}</Badge>
					<Badge>CPU P50 {worker.cpu.toFixed(1)} ms</Badge>
				</>
			}
		>
			<Stacked
				layers={worker.runs}
				parts={RUN_PARTS}
				name={`Worker ${worker.name} 调用`}
				height={180}
			/>
		</Panel>
	);
};

const CAUSES: Readonly<Record<Cause, string>> = {
	fault: "站点异常",
	refusal: "已拦截",
	habit: "浏览器自动请求",
	probe: "漏洞扫描",
};

const FAILURES: Columns<Failure> = [
	{
		accessorKey: "status",
		header: "状态码",
		cell: ({ row }) => <StatusBadge status={row.original.status} />,
	},
	{ id: "path", accessorFn: ({ host, path }) => `${host}${path}`, header: "URL" },
	{
		accessorKey: "cause",
		header: "类型",
		cell: ({ row }) => {
			const { cause } = row.original;
			return <Badge tone={cause === "fault" ? "poor" : "plain"}>{CAUSES[cause]}</Badge>;
		},
	},
	{ accessorKey: "count", header: "请求数", cell: ({ row }) => formatCount(row.original.count) },
];

const SCOPES = { all: "全部", faults: "仅站点异常" } as const;

const Failures = ({ broken }: { readonly broken: readonly Broken[] }) => {
	const [scope, setScope] = useState<keyof typeof SCOPES>("all");
	const rows = useMemo(
		() => failuresOf(broken).filter(({ cause }) => scope === "all" || cause === "fault"),
		[broken, scope],
	);
	return (
		<Panel
			title="错误请求"
			count={formatCount(rows.length)}
			isWide
			isFlush
			tools={<Choice label="错误类型" names={SCOPES} value={scope} onChange={setScope} />}
		>
			<Table columns={FAILURES} rows={rows} label="错误请求" ends={["count"]} />
		</Panel>
	);
};

export const Health = ({ view }: { readonly view: View }) => {
	const query = useQuery(health(view));
	return (
		<Loaded query={query}>
			{(data) => (
				<Grid>
					<Alerts alerts={alertsOf(data)} />
					<Panel title="响应状态码" isWide>
						<Stacked layers={data.flow} parts={ANSWER_PARTS} name="响应状态码" />
					</Panel>
					<Speeds speeds={data.speeds} />
					{data.workers.map((worker) => (
						<Runs key={worker.name} worker={worker} />
					))}
					<Failures broken={data.broken} />
				</Grid>
			)}
		</Loaded>
	);
};

const NARROW = "@media (max-width: 860px)";

const tones = stylex.create({
	good: { color: look.good },
	fair: { color: look.fair },
	poor: { color: look.poor },
});

const styles = stylex.create({
	fine: { display: "flex", alignItems: "center", gap: 8, color: look.text },
	alert: {
		display: "flex",
		alignItems: "center",
		gap: 10,
		minHeight: 38,
		paddingBlock: 6,
		paddingInline: 16,
		borderTopWidth: 1,
		borderTopStyle: "solid",
		borderTopColor: look.line,
	},
	sign: { flexShrink: 0 },
	what: { minWidth: 0, color: look.text, overflowWrap: "anywhere" },
	size: {
		marginInlineStart: "auto",
		whiteSpace: "nowrap",
		color: look.quiet,
		fontVariantNumeric: "tabular-nums",
	},
	vitals: {
		display: "grid",
		gridTemplateColumns: {
			default: "repeat(5, minmax(0, 1fr))",
			[NARROW]: "repeat(2, minmax(0, 1fr))",
		},
		gap: "20px 20px",
	},
	vital: { display: "grid", gap: 2, minWidth: 0 },
	metric: { fontSize: 12, color: look.quiet },
	reading: { display: "grid", gap: 8 },
	value: {
		fontSize: 20,
		fontWeight: 600,
		lineHeight: 1.3,
		letterSpacing: "-0.02em",
		whiteSpace: "nowrap",
		color: look.text,
		fontVariantNumeric: "tabular-nums",
	},
	grades: {
		display: "flex",
		gap: 2,
		height: 6,
		overflow: "hidden",
		borderRadius: 3,
		backgroundColor: look.chosen,
	},
	grade: { flexBasis: 0, minWidth: 3 },
});
