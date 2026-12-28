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
import type { ReactNode } from "react";

import { RefusedError } from "#/client/admin.ts";
import type { Share } from "#/domain/admin.ts";

import { color } from "../tokens.stylex.ts";
import { formatCount } from "./words.ts";

interface PanelProps {
	readonly title: string;
	/** One line that says how to read it. */
	readonly note?: string;
	readonly isWide?: boolean;
	readonly children: ReactNode;
}

export const Panel = ({ title, note, isWide = false, children }: PanelProps) => (
	<section {...stylex.props(styles.panel, isWide && styles.wide)}>
		<header>
			<h2 {...stylex.props(styles.title)}>{title}</h2>
			{note !== undefined && <p {...stylex.props(styles.note)}>{note}</p>}
		</header>
		{children}
	</section>
);

export const Grid = ({ children }: { readonly children: ReactNode }) => (
	<div {...stylex.props(styles.grid)}>{children}</div>
);

export interface FactProps {
	readonly name: string;
	readonly value: string;
	readonly note?: string;
	readonly tone?: "good" | "fair" | "poor";
}

export const Facts = ({ facts }: { readonly facts: readonly FactProps[] }) => (
	<dl {...stylex.props(styles.facts)}>
		{facts.map(({ name, value, note, tone }) => (
			<div key={name} {...stylex.props(styles.fact)}>
				<dt {...stylex.props(styles.note)}>{name}</dt>
				<dd {...stylex.props(styles.value, tone !== undefined && tones[tone])}>{value}</dd>
				{note !== undefined && <dd {...stylex.props(styles.note)}>{note}</dd>}
			</div>
		))}
	</dl>
);

interface SharesProps {
	readonly shares: readonly Share[];
	readonly nameOf?: (name: string) => string;
}

/** Names with bars behind them, as long as they are frequent. */
export const Shares = ({ shares, nameOf = String }: SharesProps) => {
	const most = Math.max(1, ...shares.map(({ count }) => count));
	return shares.length === 0 ? (
		<Nothing />
	) : (
		<ol {...stylex.props(styles.shares)}>
			{shares.map(({ name, count }) => (
				<li key={name} {...stylex.props(styles.share)}>
					<span {...stylex.props(styles.bar)} style={{ width: `${(count / most) * 100}%` }} />
					<span {...stylex.props(styles.name)} title={nameOf(name)}>
						{nameOf(name) || "直接打开"}
					</span>
					<span {...stylex.props(styles.count)}>{formatCount(count)}</span>
				</li>
			))}
		</ol>
	);
};

export const Nothing = ({ children = "这段时间没有数据" }: { readonly children?: ReactNode }) => (
	<p {...stylex.props(styles.note)}>{children}</p>
);

const reasonOf = (error: unknown): string => {
	const status = error instanceof RefusedError ? error.status : 0;
	switch (status) {
		case 401: {
			return "登录过期了，刷新页面重新登录";
		}
		case 503: {
			return "这部分还没配置好";
		}
		case 502: {
			return "Cloudflare 没有回应，一分钟后会自动再试";
		}
		default: {
			return "没有取到数据，一分钟后会自动再试";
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
						下面是之前的数据：{reasonOf(query.error)}
					</p>
				)}
				<div {...stylex.props(query.isPlaceholderData && styles.old)}>{children(query.data)}</div>
			</div>
		);
	}
	return (
		<p role="status" {...stylex.props(styles.wait)}>
			{query.isError ? reasonOf(query.error) : "正在取数据"}
		</p>
	);
};

const features = tableFeatures({ rowSortingFeature, sortedRowModel: createSortedRowModel() });
export type Columns<T extends RowData> = readonly ColumnDef<typeof features, T>[];

interface TableProps<T extends RowData> {
	/** Both have to stay the same object while they say the same. */
	readonly columns: Columns<T>;
	readonly rows: readonly T[];
	readonly label: string;
	readonly onPick?: (row: T) => void;
}

/** A table that sorts by the column whose name is pressed. */
export const Table = <T extends RowData>({ columns, rows, label, onPick }: TableProps<T>) => {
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
										{...stylex.props(styles.cell, styles.head)}
									>
										<button
											type="button"
											aria-label={`按${String(header.column.columnDef.header)}排序`}
											onClick={header.column.getToggleSortingHandler()}
											{...stylex.props(styles.sort)}
										>
											<table.FlexRender header={header} />
											{sorted === false ? "" : sorted === "asc" ? " ↑" : " ↓"}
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
								<td key={cell.id} {...stylex.props(styles.cell)}>
									{onPick && index === 0 ? (
										// The whole row can be pressed. A keyboard needs something to land on.
										<button type="button" aria-label={`打开 ${String(cell.getValue())}`}>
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

const NARROW = "@media (max-width: 760px)";

const tones = stylex.create({
	good: { color: "#8fd694" },
	fair: { color: "#ffc37a" },
	poor: { color: "#ff8a80" },
});

const styles = stylex.create({
	grid: {
		display: "grid",
		gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", [NARROW]: "minmax(0, 1fr)" },
		gap: "1rem",
	},
	panel: {
		display: "grid",
		alignContent: "start",
		gap: "1rem",
		minWidth: 0,
		padding: { default: "1.25rem", [NARROW]: "1rem" },
		backgroundColor: color.raised,
		borderRadius: 14,
	},
	wide: { gridColumn: "1 / -1" },
	title: { fontSize: "1rem", fontWeight: 620 },
	note: { fontSize: "0.8125rem", lineHeight: 1.5, color: color.quiet },
	wait: { paddingBlock: "3rem", textAlign: "center", color: color.quiet },
	loaded: { display: "grid", gap: "1rem", minWidth: 0 },
	alert: { color: "#ffc37a" },
	// These numbers belong to what was chosen before.
	old: { opacity: 0.35 },
	facts: {
		display: "grid",
		gridTemplateColumns: "repeat(auto-fit, minmax(9rem, 1fr))",
		gap: "1rem 1.5rem",
	},
	fact: { display: "grid", alignContent: "start", gap: "0.125rem" },
	value: {
		fontSize: "1.75rem",
		fontWeight: 620,
		lineHeight: 1.2,
		letterSpacing: "-0.02em",
		fontVariantNumeric: "tabular-nums",
	},
	shares: { display: "grid", gap: 2 },
	share: {
		position: "relative",
		display: "flex",
		justifyContent: "space-between",
		gap: "1rem",
		padding: "0.375rem 0.625rem",
		fontSize: "0.875rem",
	},
	bar: {
		position: "absolute",
		insetBlock: 0,
		left: 0,
		borderRadius: 6,
		backgroundColor: color.line,
	},
	name: {
		position: "relative",
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
	},
	count: { position: "relative", fontVariantNumeric: "tabular-nums" },
	scroll: { overflowX: "auto", maxHeight: "36rem", overflowY: "auto" },
	table: {
		width: "100%",
		borderCollapse: "collapse",
		fontSize: "0.875rem",
		fontVariantNumeric: "tabular-nums",
	},
	head: {
		position: "sticky",
		top: 0,
		backgroundColor: color.raised,
		fontWeight: 500,
		color: color.quiet,
	},
	sort: { whiteSpace: "nowrap", minHeight: "1.5rem" },
	row: { borderTopWidth: 1, borderTopStyle: "solid", borderTopColor: color.faint },
	press: {
		cursor: "pointer",
		backgroundColor: { default: null, ":hover": color.faint },
	},
	cell: {
		padding: "0.5rem 1rem 0.5rem 0",
		textAlign: "start",
		whiteSpace: "nowrap",
		maxWidth: "22rem",
		overflow: "hidden",
		textOverflow: "ellipsis",
	},
});
