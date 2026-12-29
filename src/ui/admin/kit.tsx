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
import { ArrowDown, ArrowUp } from "lucide-react";
import { useEffect, useState, type ComponentType, type ReactNode } from "react";

import { RefusedError } from "#/client/admin.ts";
import type { Share } from "#/domain/admin.ts";
import { Chip } from "@/components/base/badges/chip";
import { Drawer as Sheet, DrawerBody, DrawerHeader } from "@/components/base/drawer/drawer";
import {
	SegmentedControl,
	SegmentedControlItem,
} from "@/components/base/segmented-control/segmented-control";
import { Skeleton } from "@/components/base/skeleton/skeleton";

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
				{count !== undefined && <Badge>{count}</Badge>}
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
	<SegmentedControl
		aria-label={label}
		selectedKeys={[value]}
		onSelectionChange={([key]) => {
			onChange(key as T);
		}}
	>
		{(Object.keys(names) as T[]).map((one) => (
			<SegmentedControlItem key={one} id={one} className="max-sm:px-2">
				{names[one]}
			</SegmentedControlItem>
		))}
	</SegmentedControl>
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
		<Skeleton className="col-span-full h-80 rounded-2xl" />
		<Skeleton className="h-80 rounded-2xl" />
		<Skeleton className="h-80 rounded-2xl" />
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

const CHIPS = { plain: "neutral", good: "lime", fair: "yellow", poor: "rose" } as const;

export const Badge = ({
	tone = "plain",
	children,
}: {
	readonly tone?: keyof typeof CHIPS;
	readonly children: ReactNode;
}) => (
	<Chip variant="caption" color={CHIPS[tone]} className="tabular-nums">
		{children}
	</Chip>
);

export const StatusBadge = ({ status }: { readonly status: number }) => (
	<Badge tone={status >= 500 ? "poor" : status >= 400 ? "fair" : "plain"}>{status}</Badge>
);

interface DrawerProps {
	readonly title: ReactNode;
	readonly label: string;
	readonly isOpen: boolean;
	/** For a short list instead of a table. */
	readonly isNarrow?: boolean;
	readonly onClose: () => void;
	readonly children: ReactNode;
}

/**
 * Puts the keyboard into the drawer at once. React Aria takes Enter on a plain button for a screen
 * reader, and would wait until the drawer has arrived. Escape and Tab would do nothing until then.
 */
const takeFocus = (inside: HTMLDivElement | null) => {
	inside?.closest<HTMLElement>("[role=dialog]")?.focus({ preventScroll: true });
};

/** A little longer than the drawer takes to slide away. */
const SLIDE = 350;

/** More about one thing, beside the list it is from. */
export const Drawer = ({
	title,
	label,
	isOpen,
	isNarrow = false,
	onClose,
	children,
}: DrawerProps) => {
	// React Aria waits for the end of the slide. When a drawer is closed as soon as it is opened, the
	// browser may cancel the slide, and then the drawer would stay and nothing else could be pressed.
	const [isThere, setIsThere] = useState(isOpen);
	if (isOpen && !isThere) {
		setIsThere(true);
	}
	useEffect(() => {
		if (isOpen) {
			return;
		}
		const timer = setTimeout(() => {
			setIsThere(false);
		}, SLIDE);
		return () => {
			clearTimeout(timer);
		};
	}, [isOpen]);

	return isThere ? (
		<Sheet
			aria-label={label}
			size={isNarrow ? "md" : "lg"}
			isOpen={isOpen}
			onOpenChange={() => {
				onClose();
			}}
		>
			<DrawerHeader title={title} closeLabel="关闭" />
			<DrawerBody className="px-0">
				<div ref={takeFocus} {...stylex.props(styles.inside)}>
					{children}
				</div>
			</DrawerBody>
		</Sheet>
	) : undefined;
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

const styles = stylex.create({
	grid: {
		display: "grid",
		gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", [NARROW]: "minmax(0, 1fr)" },
		gap: 16,
	},
	panel: {
		minWidth: 0,
		overflow: "hidden",
		backgroundColor: look.panel,
		borderRadius: 16,
	},
	wide: { gridColumn: "1 / -1" },
	head: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		gap: 8,
		minHeight: 56,
		paddingBlock: 10,
		paddingInline: 16,
	},
	title: { fontSize: 14, fontWeight: 500, color: look.text },
	tools: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		gap: 8,
		marginInlineStart: "auto",
	},
	body: { padding: 16 },
	near: { paddingTop: 4 },
	nothing: { paddingBlock: 28, textAlign: "center", color: look.quiet },
	wait: { paddingBlock: "20vh", textAlign: "center", color: look.quiet },
	loaded: { display: "grid", gap: 16, minWidth: 0 },
	alert: { color: look.fair },
	// These numbers belong to what was chosen before.
	old: { opacity: 0.35 },
	shares: {
		display: "grid",
		gridTemplateColumns: "minmax(0, 1fr)",
		gap: 2,
		maxHeight: 360,
		overflowY: "auto",
	},
	share: {
		position: "relative",
		display: "flex",
		alignItems: "center",
		gap: 8,
		minHeight: 36,
		paddingInline: 10,
	},
	bar: {
		position: "absolute",
		insetBlock: 0,
		left: 0,
		borderRadius: 8,
		backgroundColor: "rgb(43 127 255 / 0.16)",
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
		height: 40,
		fontWeight: 500,
		color: look.quiet,
		backgroundColor: "var(--table-back, var(--color-background-secondary-default))",
		boxShadow: `inset 0 1px ${look.line}, inset 0 -1px ${look.line}`,
	},
	sort: {
		display: "inline-flex",
		alignItems: "center",
		gap: 4,
		minHeight: 24,
		whiteSpace: "nowrap",
		color: { default: null, ":hover": look.text },
	},
	// The head of the table, which stays in sight, has its own line under it.
	row: {
		borderTopWidth: { default: 1, ":first-child": 0 },
		borderTopStyle: "solid",
		borderTopColor: look.line,
	},
	press: { cursor: "pointer", backgroundColor: { default: null, ":hover": look.hover } },
	cell: {
		height: 44,
		paddingInline: { default: 12, ":first-child": 16, ":last-child": 16 },
		textAlign: "start",
		whiteSpace: "nowrap",
		maxWidth: 360,
		overflow: "hidden",
		textOverflow: "ellipsis",
	},
	end: { textAlign: "end" },
	tagged: { verticalAlign: "middle", display: "inline-flex", alignItems: "center", gap: 7 },
	inside: {
		"--table-height": "none",
		"--table-back": "var(--color-background-full)",
		fontSize: 13,
		color: look.soft,
		userSelect: "text",
	},
	facts: {
		display: "grid",
		gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
		padding: "4px 16px 16px",
		gap: "2px 24px",
	},
	fact: { display: "flex", alignItems: "center", gap: 12, minHeight: 30, color: look.text },
	term: { width: 72, flexShrink: 0, color: look.quiet },
});
