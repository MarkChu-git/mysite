import * as stylex from "@stylexjs/stylex";
import { areaY, defineChart, lineY } from "@tanstack/charts";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { scalePoint } from "@tanstack/charts/scales/point";
import { tooltip } from "@tanstack/charts/tooltip";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { traffic, visitor, type View } from "#/client/admin.ts";
import type { Point, Step, Traffic, Visitor } from "#/domain/admin.ts";

import { color } from "../tokens.stylex.ts";
import { Facts, Grid, Loaded, Panel, Shares, Table, type Columns } from "./kit.tsx";
import {
	formatBytes,
	formatCount,
	formatCountry,
	formatDevice,
	formatRobot,
	formatSecond,
	formatTime,
} from "./words.ts";

const LIGHT = "#ffb35c";

/** Opened pages over time. */
const Views = ({ points }: { readonly points: readonly Point[] }) => {
	const definition = useMemo(() => {
		const rows = points.map(({ at, views }) => ({ at: formatTime(at), views }));
		const every = Math.max(1, Math.ceil(rows.length / 6));
		const ticks = rows.filter((_, index) => index % every === 0).map(({ at }) => at);
		return defineChart({
			marks: [
				decorative(areaY(rows, { x: "at", y: "views", fill: LIGHT, fillOpacity: 0.14 })),
				lineY(rows, { x: "at", y: "views", stroke: LIGHT, strokeWidth: 2 }),
			],
			scales: {
				x: { scale: scalePoint, axis: { ticks: { values: ticks } } },
				y: { scale: scaleLinear, nice: true, grid: true },
			},
			tooltip,
		});
	}, [points]);
	return <Chart definition={definition} height={240} ariaLabel="每段时间打开了多少次页面" />;
};

const PEOPLE: Columns<Visitor> = [
	{ accessorKey: "ip", header: "IP" },
	{ accessorKey: "last", header: "最近", cell: ({ row }) => formatTime(row.original.last) },
	{ accessorKey: "first", header: "最早", cell: ({ row }) => formatTime(row.original.first) },
	{
		accessorKey: "country",
		header: "国家",
		cell: ({ row }) => formatCountry(row.original.country),
	},
	{ accessorKey: "device", header: "设备", cell: ({ row }) => formatDevice(row.original.device) },
	{ accessorKey: "system", header: "系统" },
	{ accessorKey: "browser", header: "浏览器" },
	{
		accessorKey: "requests",
		header: "请求",
		cell: ({ row }) => formatCount(row.original.requests),
	},
	{ accessorKey: "robot", header: "爬虫", cell: ({ row }) => formatRobot(row.original.robot) },
];

const STEPS: Columns<Step> = [
	{ accessorKey: "at", header: "时间", cell: ({ row }) => formatSecond(row.original.at) },
	{ accessorKey: "host", header: "网站" },
	{ accessorKey: "path", header: "地址" },
	{ accessorKey: "status", header: "状态" },
	{ accessorKey: "count", header: "次数" },
	{ accessorKey: "agent", header: "浏览器标识" },
];

const One = ({
	view,
	ip,
	onClose,
}: {
	readonly view: View;
	readonly ip: string;
	readonly onClose: () => void;
}) => {
	const query = useQuery(visitor(view, ip));
	return (
		<Panel title={ip} note="这个 IP 打开过的每个地址，最近的在前，最多 300 条" isWide>
			<button type="button" onClick={onClose} {...stylex.props(styles.back)}>
				回到全部访客
			</button>
			<Loaded query={query}>
				{(steps) => <Table columns={STEPS} rows={steps} label={`${ip} 的请求`} />}
			</Loaded>
		</Panel>
	);
};

/** What has to be known to read the list, beside what it shows. */
const noteOf = ({ own, isPartial }: Traffic): string =>
	[
		"点一行，看这个 IP 打开过什么",
		own && `你现在的 IP 是 ${own}，你打开后台的请求不算在内`,
		isPartial && "访客太多，这里只列出请求最多的一部分，“最早”也可能不准",
	]
		.filter(Boolean)
		.join("；");

const People = ({ view, data }: { readonly view: View; readonly data: Traffic }) => {
	const { visitors } = data;
	const [ip, setIp] = useState<string>();
	const [isRobotToo, setIsRobotToo] = useState(true);
	const rows = useMemo(
		() => (isRobotToo ? visitors : visitors.filter(({ robot }) => robot === "")),
		[isRobotToo, visitors],
	);
	return ip === undefined ? (
		<Panel title={`访客（${formatCount(rows.length)} 个 IP）`} note={noteOf(data)} isWide>
			<label {...stylex.props(styles.choice)}>
				<input
					type="checkbox"
					checked={isRobotToo}
					onChange={({ target }) => {
						setIsRobotToo(target.checked);
					}}
				/>
				包括已知爬虫
			</label>
			<Table
				columns={PEOPLE}
				rows={rows}
				label="访客"
				onPick={(one) => {
					setIp(one.ip);
				}}
			/>
		</Panel>
	) : (
		<One
			view={view}
			ip={ip}
			onClose={() => {
				setIp(undefined);
			}}
		/>
	);
};

const factsOf = ({ visits, views, requests, bytes, visitors, isPartial }: Traffic) => [
	{ name: "访问", value: formatCount(visits), note: "从别处来，或直接打开" },
	{ name: "打开页面", value: formatCount(views), note: "浏览器真的跑起来的" },
	{
		name: "不同 IP",
		value: `${formatCount(visitors.length)}${isPartial ? "+" : ""}`,
		note: "包括爬虫和扫描",
	},
	{ name: "请求", value: formatCount(requests), note: "包括图片和脚本" },
	{ name: "流量", value: formatBytes(bytes) },
];

export const Visitors = ({ view }: { readonly view: View }) => {
	const query = useQuery(traffic(view));
	return (
		<Loaded query={query}>
			{(data) => (
				<Grid>
					<Panel
						title="总览"
						{...(view.range !== "day" && { note: "按 UTC 分天，今天还没过完" })}
						isWide
					>
						<Facts facts={factsOf(data)} />
						<Views points={data.points} />
					</Panel>
					<Panel title="看得最多的页面">
						<Shares shares={data.pages} />
					</Panel>
					<Panel title="从哪来">
						<Shares shares={data.referrers} />
					</Panel>
					<Panel title="国家">
						<Shares shares={data.countries} nameOf={formatCountry} />
					</Panel>
					<Panel title="系统和浏览器">
						<Shares shares={data.systems} />
						<Shares shares={data.browsers} />
					</Panel>
					<People view={view} data={data} />
				</Grid>
			)}
		</Loaded>
	);
};

const styles = stylex.create({
	back: {
		justifySelf: "start",
		color: { default: color.quiet, ":hover": color.text },
		minHeight: "2rem",
	},
	choice: { display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.875rem" },
});
