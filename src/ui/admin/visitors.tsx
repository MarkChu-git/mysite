import * as stylex from "@stylexjs/stylex";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { lazy, Suspense, useMemo, useState, type ReactNode } from "react";

import { traffic, visitor, type View } from "#/client/admin.ts";
import type { Point, Step, Traffic, Visitor } from "#/domain/admin.ts";

import { Spark } from "./chart.tsx";
import { DeviceIcon, Flag, Icon, NamedIcon } from "./icons.tsx";
import {
	Badge,
	Choice,
	Drawer,
	Facts,
	Grid,
	Loaded,
	Panel,
	Shares,
	StatusBadge,
	Table,
	Tagged,
	type Columns,
} from "./kit.tsx";
import { useLast } from "./last.ts";
import { look } from "./look.stylex.ts";
import { Tiles, type Metric } from "./tiles.tsx";
import {
	formatBytes,
	formatCount,
	formatCountry,
	formatDevice,
	formatProgram,
	formatRobot,
	formatSecond,
	formatTime,
} from "./words.ts";

const WorldMap = lazy(() => import("./map.tsx"));

const PEOPLE: Columns<Visitor> = [
	{
		accessorKey: "ip",
		header: "IP",
		cell: ({ row }) => (
			<Tagged icon={<Flag name={row.original.country} />}>
				<span {...stylex.props(styles.ip)}>{row.original.ip}</span>
			</Tagged>
		),
	},
	{
		accessorKey: "country",
		header: "地区",
		cell: ({ row }) => formatCountry(row.original.country),
	},
	{
		accessorKey: "device",
		header: "设备",
		cell: ({ row }) => (
			<Tagged icon={<DeviceIcon device={row.original.device} />}>
				{formatDevice(row.original.device)}
			</Tagged>
		),
	},
	{
		accessorKey: "system",
		header: "系统",
		cell: ({ row }) => (
			<Tagged icon={<NamedIcon name={row.original.system} />}>
				{formatProgram(row.original.system)}
			</Tagged>
		),
	},
	{
		accessorKey: "browser",
		header: "浏览器",
		cell: ({ row }) => (
			<Tagged icon={<NamedIcon name={row.original.browser} />}>
				{formatProgram(row.original.browser)}
			</Tagged>
		),
	},
	{
		accessorKey: "robot",
		header: "爬虫",
		cell: ({ row }) =>
			row.original.robot !== "" && <Badge>{formatRobot(row.original.robot)}</Badge>,
	},
	{
		id: "activity",
		accessorFn: ({ activity }) => activity.filter((count) => count > 0).length,
		header: "活跃度",
		cell: ({ row }) => <Spark values={row.original.activity} />,
	},
	{
		accessorKey: "requests",
		header: "请求数",
		cell: ({ row }) => formatCount(row.original.requests),
	},
	{ accessorKey: "last", header: "最近访问", cell: ({ row }) => formatTime(row.original.last) },
];

const STEPS: Columns<Step> = [
	{ accessorKey: "at", header: "时间", cell: ({ row }) => formatSecond(row.original.at) },
	{
		accessorKey: "status",
		header: "状态码",
		cell: ({ row }) => <StatusBadge status={row.original.status} />,
	},
	{
		id: "path",
		accessorFn: ({ host, path }) => `${host}${path}`,
		header: "URL",
	},
	{ accessorKey: "count", header: "次数" },
	{ accessorKey: "agent", header: "User-Agent" },
];

const factsOf = (one: Visitor): readonly (readonly [name: string, value: ReactNode])[] => [
	[
		"地区",
		<Tagged key="country" icon={<Flag name={one.country} />}>
			{formatCountry(one.country)}
		</Tagged>,
	],
	[
		"设备",
		<Tagged key="device" icon={<DeviceIcon device={one.device} />}>
			{formatDevice(one.device)}
		</Tagged>,
	],
	[
		"系统",
		<Tagged key="system" icon={<NamedIcon name={one.system} />}>
			{formatProgram(one.system)}
		</Tagged>,
	],
	[
		"浏览器",
		<Tagged key="browser" icon={<NamedIcon name={one.browser} />}>
			{formatProgram(one.browser)}
		</Tagged>,
	],
	["首次访问", formatTime(one.first)],
	["最近访问", formatTime(one.last)],
	["请求数", formatCount(one.requests)],
	["爬虫", one.robot === "" ? "—" : <Badge key="robot">{formatRobot(one.robot)}</Badge>],
];

const One = ({
	view,
	one,
	isOpen,
	onClose,
}: {
	readonly view: View;
	readonly one: Visitor;
	readonly isOpen: boolean;
	readonly onClose: () => void;
}) => {
	const query = useQuery(visitor(view, one.ip));
	return (
		<Drawer
			title={<span {...stylex.props(styles.ip)}>{one.ip}</span>}
			label={`访客 ${one.ip}`}
			isOpen={isOpen}
			onClose={onClose}
		>
			<Facts facts={factsOf(one)} />
			<div {...stylex.props(styles.activity)}>
				<Spark isTall values={one.activity} />
			</div>
			<Loaded query={query}>
				{(steps) => <Table columns={STEPS} rows={steps} label="请求记录" ends={["count"]} />}
			</Loaded>
		</Drawer>
	);
};

const KINDS = { all: "全部", people: "非爬虫", robots: "爬虫" } as const;
type Kind = keyof typeof KINDS;

const People = ({ view, data }: { readonly view: View; readonly data: Traffic }) => {
	const { visitors, isPartial } = data;
	const [ip, setIp] = useState<string>();
	const [kind, setKind] = useState<Kind>("all");
	const [text, setText] = useState("");
	const rows = useMemo(() => {
		const words = text.trim().toLowerCase();
		return visitors.filter(
			(one) =>
				(kind === "all" || (one.robot === "") === (kind === "people")) &&
				[
					one.ip,
					formatCountry(one.country),
					formatProgram(one.system),
					formatProgram(one.browser),
				].some((value) => value.toLowerCase().includes(words)),
		);
	}, [kind, text, visitors]);
	const one = visitors.find((other) => other.ip === ip);
	const last = useLast(one);
	return (
		<Panel
			title="访客明细"
			count={`${formatCount(rows.length)}${isPartial ? "+" : ""}`}
			isWide
			isFlush
			tools={
				<>
					<label {...stylex.props(styles.search)}>
						<Icon of={Search} />
						<input
							type="search"
							aria-label="筛选访客"
							placeholder="筛选"
							value={text}
							onChange={({ target }) => {
								setText(target.value);
							}}
							{...stylex.props(styles.input)}
						/>
					</label>
					<Choice label="访客类型" names={KINDS} value={kind} onChange={setKind} />
				</>
			}
		>
			<Table
				columns={PEOPLE}
				rows={rows}
				label="访客明细"
				ends={["requests", "last"]}
				onPick={(picked) => {
					setIp(picked.ip);
				}}
			/>
			{last !== undefined && (
				<One
					view={view}
					one={last}
					isOpen={one !== undefined}
					onClose={() => {
						setIp(undefined);
					}}
				/>
			)}
		</Panel>
	);
};

const metricsOf = (data: Traffic): readonly Metric[] => {
	const of = (key: Exclude<keyof Point, "at">) =>
		data.points.map((point) => ({ at: point.at, value: point[key] }));
	return [
		{
			name: "独立访客",
			value: `${formatCount(data.visitors.length)}${data.isPartial ? "+" : ""}`,
			moments: of("visitors"),
		},
		{ name: "访问次数", value: formatCount(data.visits), moments: of("visits") },
		{ name: "页面浏览量", value: formatCount(data.views), moments: of("views") },
		{ name: "请求数", value: formatCount(data.requests), moments: of("requests") },
		{
			name: "传输流量",
			value: formatBytes(data.bytes),
			moments: of("bytes"),
			format: formatBytes,
		},
	];
};

export const Visitors = ({ view }: { readonly view: View }) => {
	const query = useQuery(traffic(view));
	return (
		<Loaded query={query}>
			{(data) => (
				<Grid>
					<Tiles metrics={metricsOf(data)} />
					<Panel title="地理分布" isWide>
						<div {...stylex.props(styles.world)}>
							<Suspense fallback={<div {...stylex.props(styles.room)} />}>
								<WorldMap shares={data.countries} />
							</Suspense>
							<Shares shares={data.countries} nameOf={formatCountry} Sign={Flag} />
						</div>
					</Panel>
					<Panel title="热门页面">
						<Shares shares={data.pages} Sign={NamedIcon} />
					</Panel>
					<Panel title="来源">
						<Shares shares={data.referrers} Sign={NamedIcon} />
					</Panel>
					<Panel title="操作系统">
						<Shares shares={data.systems} Sign={NamedIcon} nameOf={formatProgram} />
					</Panel>
					<Panel title="浏览器">
						<Shares shares={data.browsers} Sign={NamedIcon} nameOf={formatProgram} />
					</Panel>
					<People view={view} data={data} />
				</Grid>
			)}
		</Loaded>
	);
};

const NARROW = "@media (max-width: 860px)";

const styles = stylex.create({
	ip: { fontWeight: 500, color: look.text, fontVariantNumeric: "tabular-nums" },
	world: {
		display: "grid",
		gridTemplateColumns: {
			default: "minmax(0, 2fr) minmax(0, 1fr)",
			[NARROW]: "minmax(0, 1fr)",
		},
		alignItems: "start",
		gap: 24,
	},
	room: { height: 320 },
	activity: { paddingInline: 16, paddingBottom: 16 },
	search: {
		display: "flex",
		alignItems: "center",
		gap: 6,
		height: 36,
		paddingInline: 12,
		borderRadius: 18,
		backgroundColor: look.raised,
		boxShadow: { default: null, ":focus-within": `inset 0 0 0 2px ${look.accent}` },
	},
	input: {
		width: 140,
		// A phone zooms into anything smaller.
		fontSize: { default: 14, "@media (pointer: coarse)": 16 },
		color: look.text,
		outline: "none",
		backgroundColor: "transparent",
		borderWidth: 0,
		"::placeholder": { color: look.quiet },
	},
});
