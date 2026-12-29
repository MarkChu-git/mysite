/** The few pieces that every admin page is made of. */
import * as stylex from "@stylexjs/stylex";
import type { UseQueryResult } from "@tanstack/react-query";
import {
	createSortedRowModel,
	rowSortingFeature,
	tableFeatures,
	useTable,
	type ColumnDef,
	type RowData,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import { useLayoutEffect, useRef, type ComponentType, type ReactNode } from "react";

import { RefusedError } from "#/client/admin.ts";
import type { Share } from "#/domain/admin.ts";

import { Icon } from "./icons.tsx";
import { look } from "./look.stylex.ts";
import { formatCount, formatPercent } from "./words.ts";

interface PanelProps {
	/** Left out where what is in it says itself what it is. */
	readonly title?: string;
	readonly count?: string;
	/** What changes the content, across from the title. */
	readonly tools?: ReactNode;
	readonly isWide?: boolean;
	/** A table reaches the edges. */
	readonly isFlush?: boolean;
	readonly children: ReactNode;
}

export const Panel = ({
	title,
	count,
	tools,
	isWide = false,
	isFlush = false,
	children,
}: PanelProps) => (
	<section {...stylex.props(styles.panel, isWide && styles.wide)}>
		{title !== undefined && (
			<header {...stylex.props(styles.head)}>
				<h2 {...stylex.props(styles.title)}>{title}</h2>
				{count !== undefined && <span {...stylex.props(styles.badge)}>{count}</span>}
				{tools !== undefined && <div {...stylex.props(styles.tools)}>{tools}</div>}
			</header>
		)}
		<div {...stylex.props(!isFlush && styles.body, !isFlush && title !== undefined && styles.near)}>
			{children}
		</div>
	</section>
);

export const Grid = ({ children }: { readonly children: ReactNode }) => (
	<div {...stylex.props(styles.grid)}>{children}</div>
);

interface ChoiceProps<T extends string> {
	readonly label: string;
	readonly names: Readonly<Record<T, string>>;
	readonly value: T;
	readonly onChange: (value: T) => void;
}

export const Choice = <T extends string>({ label, names, value, onChange }: ChoiceProps<T>) => (
	<div role="group" aria-label={label} {...stylex.props(styles.choice)}>
		{(Object.keys(names) as T[]).map((one) => (
			<button
				key={one}
				type="button"
				aria-pressed={one === value}
				onClick={() => {
					onChange(one);
				}}
				{...stylex.props(styles.option, one === value && styles.chosen)}
			>
				{names[one]}
			</button>
		))}
	</div>
);

interface SharesProps {
	readonly shares: readonly Share[];
	readonly Sign: ComponentType<{ readonly name: string }>;
	readonly nameOf?: (name: string) => string;
}

/** Names with bars behind them, as long as they are frequent. */
export const Shares = ({ shares, Sign, nameOf = String }: SharesProps) => {
	const most = Math.max(1, ...shares.map(({ count }) => count));
	const sum = Math.max(
		1,
		shares.reduce((all, { count }) => all + count, 0),
	);
	return shares.length === 0 ? (
		<Nothing />
	) : (
		<ol {...stylex.props(styles.shares)}>
			{shares.map(({ name, count }) => (
				<li key={name} {...stylex.props(styles.share)}>
					<span {...stylex.props(styles.bar)} style={{ width: `${(count / most) * 100}%` }} />
					<Sign name={name} />
					<span title={nameOf(name)} {...stylex.props(styles.name)}>
						{nameOf(name) || "直接访问"}
					</span>
					<span {...stylex.props(styles.part)}>{formatPercent(count / sum)}</span>
					<span {...stylex.props(styles.count)}>{formatCount(count)}</span>
				</li>
			))}
		</ol>
	);
};

export const Nothing = ({ children = "暂无数据" }: { readonly children?: ReactNode }) => (
	<p {...stylex.props(styles.nothing)}>{children}</p>
);

const reasonOf = (error: unknown): string => {
	const status = error instanceof RefusedError ? error.status : 0;
	switch (status) {
		case 401: {
			return "会话已过期，请重新登录";
		}
		case 503: {
			return "服务未配置";
		}
		case 502: {
			return "Cloudflare API 请求失败，将自动重试";
		}
		default: {
			return "数据加载失败，将自动重试";
		}
	}
};

interface LoadedProps<T> {
	readonly query: UseQueryResult<T>;
	readonly children: (data: T) => ReactNode;
}

/** Shows what has arrived, or says why nothing has. Old numbers stay until there are new ones. */
export const Loaded = <T,>({ query, children }: LoadedProps<T>) => {
	if (query.data !== undefined) {
		return (
			<div aria-busy={query.isPlaceholderData} {...stylex.props(styles.loaded)}>
				{query.isError && (
					<p role="alert" {...stylex.props(styles.alert)}>
						数据未更新：{reasonOf(query.error)}
					</p>
				)}
				<div {...stylex.props(query.isPlaceholderData && styles.old)}>{children(query.data)}</div>
			</div>
		);
	}
	return query.isError ? (
		<p role="status" {...stylex.props(styles.wait)}>
			{reasonOf(query.error)}
		</p>
	) : (
		<Bones />
	);
};

/** The shape of what is on its way. */
export const Bones = () => (
	<div role="status" aria-label="加载中" {...stylex.props(styles.grid)}>
		<div {...stylex.props(styles.panel, styles.bone, styles.wide)} />
		<div {...stylex.props(styles.panel, styles.bone)} />
		<div {...stylex.props(styles.panel, styles.bone)} />
	</div>
);

const features = tableFeatures({ rowSortingFeature, sortedRowModel: createSortedRowModel() });
export type Columns<T extends RowData> = readonly ColumnDef<typeof features, T>[];

interface TableProps<T extends RowData> {
	/** Both have to stay the same object while they say the same. */
	readonly columns: Columns<T>;
	readonly rows: readonly T[];
	readonly label: string;
	/** The columns with numbers, which line up at their end. */
	readonly ends?: readonly string[];
	readonly onPick?: (row: T) => void;
}

const NO_ENDS: readonly string[] = [];

/** A table that sorts by the column whose name is pressed. */
export const Table = <T extends RowData>({
	columns,
	rows,
	label,
	ends = NO_ENDS,
	onPick,
}: TableProps<T>) => {
	const table = useTable({ features, columns, data: rows });
	return (
		<div {...stylex.props(styles.scroll)}>
			<table aria-label={label} {...stylex.props(styles.table)}>
				<thead>
					{table.getHeaderGroups().map((group) => (
						<tr key={group.id}>
							{group.headers.map((header) => {
								const sorted = header.column.getIsSorted();
								return (
									<th
										key={header.id}
										scope="col"
										aria-sort={
											sorted === false ? "none" : sorted === "asc" ? "ascending" : "descending"
										}
										{...stylex.props(
											styles.cell,
											styles.top,
											ends.includes(header.column.id) && styles.end,
										)}
									>
										<button
											type="button"
											aria-label={`按${String(header.column.columnDef.header)}排序`}
											onClick={header.column.getToggleSortingHandler()}
											{...stylex.props(styles.sort)}
										>
											<table.FlexRender header={header} />
											{sorted !== false && <Icon of={sorted === "asc" ? ArrowUp : ArrowDown} />}
										</button>
									</th>
								);
							})}
						</tr>
					))}
				</thead>
				<tbody>
					{table.getRowModel().rows.map((row) => (
						<tr
							key={row.id}
							{...stylex.props(styles.row, onPick && styles.press)}
							onClick={
								onPick &&
								(() => {
									onPick(row.original);
								})
							}
						>
							{row.getAllCells().map((cell, index) => (
								<td
									key={cell.id}
									{...stylex.props(styles.cell, ends.includes(cell.column.id) && styles.end)}
								>
									{onPick && index === 0 ? (
										// The whole row can be pressed. A keyboard needs something to land on.
										<button type="button" aria-label={`查看 ${String(cell.getValue())}`}>
											<table.FlexRender cell={cell} />
										</button>
									) : (
										<table.FlexRender cell={cell} />
									)}
								</td>
							))}
						</tr>
					))}
				</tbody>
			</table>
			{rows.length === 0 && <Nothing />}
		</div>
	);
};

/** A sign with its name. */
export const Tagged = ({
	icon,
	children,
}: {
	readonly icon: ReactNode;
	readonly children: ReactNode;
}) => (
	<span {...stylex.props(styles.tagged)}>
		{icon}
		{children}
	</span>
);

export const Badge = ({
	tone = "plain",
	children,
}: {
	readonly tone?: "plain" | "good" | "fair" | "poor";
	readonly children: ReactNode;
}) => <span {...stylex.props(styles.badge, tone !== "plain" && backs[tone])}>{children}</span>;

export const StatusBadge = ({ status }: { readonly status: number }) => (
	<Badge tone={status >= 500 ? "poor" : status >= 400 ? "fair" : "plain"}>{status}</Badge>
);

interface DrawerProps {
	readonly title: ReactNode;
	readonly label: string;
	/** For a short list instead of a table. */
	readonly isNarrow?: boolean;
	readonly onClose: () => void;
	readonly children: ReactNode;
}

/** More about one thing, beside the list it is from. */
export const Drawer = ({ title, label, isNarrow = false, onClose, children }: DrawerProps) => {
	const dialog = useRef<HTMLDialogElement>(null);
	const sheet = useRef<HTMLDivElement>(null);
	// Closed while it is still in the page, it gives the keyboard back to where it was.
	useLayoutEffect(() => {
		const element = dialog.current;
		element?.showModal();
		sheet.current?.focus();
		return () => {
			element?.close();
		};
	}, []);
	return (
		// The keyboard closes it with Escape, which is a cancel.
		// oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
		<dialog
			ref={dialog}
			aria-label={label}
			onCancel={onClose}
			onClick={({ target, currentTarget }) => {
				// Only what is beside the content belongs to the dialog itself.
				if (target === currentTarget) {
					onClose();
				}
			}}
			{...stylex.props(styles.drawer, isNarrow && styles.narrow)}
		>
			<div ref={sheet} tabIndex={-1} {...stylex.props(styles.sheet)}>
				<header {...stylex.props(styles.head, styles.sheetHead)}>
					<h2 {...stylex.props(styles.title, styles.long)}>{title}</h2>
					<button type="button" aria-label="关闭" onClick={onClose} {...stylex.props(styles.close)}>
						<Icon of={X} />
					</button>
				</header>
				<div {...stylex.props(styles.inside)}>{children}</div>
			</div>
		</dialog>
	);
};

/** What is known about one thing, line by line. */
export const Facts = ({
	facts,
}: {
	readonly facts: readonly (readonly [name: string, value: ReactNode])[];
}) => (
	<dl {...stylex.props(styles.facts)}>
		{facts.map(([name, value]) => (
			<div key={name} {...stylex.props(styles.fact)}>
				<dt {...stylex.props(styles.term)}>{name}</dt>
				<dd>{value}</dd>
			</div>
		))}
	</dl>
);

const NARROW = "@media (max-width: 860px)";

const pulse = stylex.keyframes({ "50%": { opacity: 0.45 } });
const slide = stylex.keyframes({ from: { transform: "translateX(24px)", opacity: 0 } });

const backs = stylex.create({
	good: { color: look.good, backgroundColor: "rgb(39 176 74 / 0.14)" },
	fair: { color: look.fair, backgroundColor: "rgb(251 179 21 / 0.13)" },
	poor: { color: look.poor, backgroundColor: "rgb(235 87 87 / 0.15)" },
});

const styles = stylex.create({
	grid: {
		display: "grid",
		gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", [NARROW]: "minmax(0, 1fr)" },
		gap: 12,
	},
	panel: {
		minWidth: 0,
		overflow: "hidden",
		backgroundColor: look.panel,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: look.line,
		borderRadius: 10,
	},
	wide: { gridColumn: "1 / -1" },
	bone: {
		height: 300,
		animationName: pulse,
		animationDuration: "1.6s",
		animationIterationCount: "infinite",
	},
	head: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		gap: 8,
		minHeight: 44,
		paddingBlock: 6,
		paddingInline: 16,
	},
	title: { fontSize: 13, fontWeight: 560, color: look.text },
	long: { minWidth: 0, overflowWrap: "anywhere" },
	tools: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		gap: 8,
		marginInlineStart: "auto",
	},
	body: { padding: 16 },
	near: { paddingTop: 4 },
	badge: {
		display: "inline-flex",
		alignItems: "center",
		gap: 4,
		paddingInline: 6,
		height: 20,
		borderRadius: 5,
		fontSize: 12,
		fontWeight: 500,
		color: look.quiet,
		backgroundColor: look.chosen,
		fontVariantNumeric: "tabular-nums",
	},
	choice: {
		display: "flex",
		padding: 2,
		borderRadius: 7,
		backgroundColor: look.raised,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: look.line,
	},
	option: {
		minHeight: 24,
		paddingInline: 10,
		borderRadius: 5,
		fontSize: 12,
		fontWeight: 500,
		whiteSpace: "nowrap",
		color: { default: look.quiet, ":hover": look.text },
	},
	chosen: { color: look.text, backgroundColor: "rgb(255 255 255 / 0.1)" },
	nothing: { paddingBlock: 28, textAlign: "center", color: look.quiet },
	wait: { paddingBlock: "20vh", textAlign: "center", color: look.quiet },
	loaded: { display: "grid", gap: 12, minWidth: 0 },
	alert: { color: look.fair },
	// These numbers belong to what was chosen before.
	old: { opacity: 0.35 },
	shares: {
		display: "grid",
		gridTemplateColumns: "minmax(0, 1fr)",
		gap: 2,
		maxHeight: 340,
		overflowY: "auto",
	},
	share: {
		position: "relative",
		display: "flex",
		alignItems: "center",
		gap: 8,
		minHeight: 30,
		paddingInline: 8,
	},
	bar: {
		position: "absolute",
		insetBlock: 0,
		left: 0,
		borderRadius: 5,
		backgroundColor: "rgb(108 120 230 / 0.2)",
	},
	name: {
		position: "relative",
		flexGrow: 1,
		minWidth: 0,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
		color: look.text,
	},
	part: {
		position: "relative",
		fontSize: 12,
		color: look.quiet,
		fontVariantNumeric: "tabular-nums",
	},
	count: {
		position: "relative",
		minWidth: 44,
		textAlign: "end",
		fontWeight: 500,
		color: look.text,
		fontVariantNumeric: "tabular-nums",
	},
	scroll: { overflow: "auto", maxHeight: "var(--table-height, 560px)" },
	table: { width: "100%", borderCollapse: "collapse", fontVariantNumeric: "tabular-nums" },
	top: {
		position: "sticky",
		top: 0,
		zIndex: 1,
		height: 32,
		fontSize: 12,
		fontWeight: 500,
		color: look.quiet,
		backgroundColor: look.panel,
		boxShadow: `inset 0 -1px ${look.line}`,
	},
	sort: {
		display: "inline-flex",
		alignItems: "center",
		gap: 4,
		minHeight: 24,
		whiteSpace: "nowrap",
		color: { default: null, ":hover": look.text },
	},
	row: { borderTopWidth: 1, borderTopStyle: "solid", borderTopColor: "rgb(255 255 255 / 0.04)" },
	press: { cursor: "pointer", backgroundColor: { default: null, ":hover": look.hover } },
	cell: {
		height: 36,
		paddingInline: { default: 12, ":first-child": 16, ":last-child": 16 },
		textAlign: "start",
		whiteSpace: "nowrap",
		maxWidth: 360,
		overflow: "hidden",
		textOverflow: "ellipsis",
	},
	end: { textAlign: "end" },
	tagged: { verticalAlign: "middle", display: "inline-flex", alignItems: "center", gap: 7 },
	drawer: {
		position: "fixed",
		insetBlock: 0,
		insetInlineStart: "auto",
		insetInlineEnd: 0,
		width: "min(680px, 100vw)",
		maxWidth: "none",
		height: "100dvh",
		maxHeight: "none",
		margin: 0,
		padding: 0,
		color: look.soft,
		backgroundColor: look.panel,
		borderWidth: 0,
		borderInlineStartWidth: 1,
		borderStyle: "solid",
		borderColor: look.line,
		boxShadow: "-24px 0 64px rgb(0 0 0 / 0.5)",
		animationName: { default: slide, "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: "180ms",
		animationTimingFunction: "cubic-bezier(0.23, 1, 0.32, 1)",
		"::backdrop": { backgroundColor: "rgb(0 0 0 / 0.45)" },
	},
	sheet: {
		display: "grid",
		gridTemplateRows: "auto minmax(0, 1fr)",
		height: "100%",
		outline: "none",
	},
	sheetHead: {
		flexWrap: "nowrap",
		minHeight: 52,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: look.line,
	},
	narrow: { width: "min(400px, 100vw)" },
	close: {
		display: "grid",
		placeItems: "center",
		width: 28,
		height: 28,
		marginInlineStart: "auto",
		borderRadius: 6,
		backgroundColor: { default: null, ":hover": look.chosen },
	},
	inside: { "--table-height": "none", overflowY: "auto", overscrollBehavior: "contain" },
	facts: {
		display: "grid",
		gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
		padding: 16,
		gap: "2px 24px",
	},
	fact: { display: "flex", alignItems: "center", gap: 12, minHeight: 30, color: look.text },
	term: { width: 72, flexShrink: 0, color: look.quiet },
});
