import * as stylex from "@stylexjs/stylex";
import {
	QueryCache,
	QueryClient,
	QueryClientProvider,
	useMutation,
	useQuery,
} from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
	Activity,
	ArrowUpRight,
	ChartNoAxesColumn,
	LogOut,
	NotebookPen,
	ScanSearch,
	type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { siGithub } from "simple-icons";

import { me, RefusedError, signIn, signOut, TABS, type State, type Tab } from "#/client/admin.ts";
import type { Host, Range } from "#/domain/admin.ts";

import { Content } from "./content.tsx";
import { Health } from "./health.tsx";
import { Icon } from "./icons.tsx";
import { Choice } from "./kit.tsx";
import { look } from "./look.stylex.ts";
import { SearchPage } from "./search.tsx";
import { Visitors } from "./visitors.tsx";

const PAGES = { visitors: Visitors, health: Health, seo: SearchPage, content: Content } as const;
const ICONS: Readonly<Record<Tab, LucideIcon>> = {
	visitors: ChartNoAxesColumn,
	health: Activity,
	seo: ScanSearch,
	content: NotebookPen,
};

const RANGE_NAMES: Readonly<Record<Range, string>> = {
	day: "24 小时",
	week: "7 天",
	month: "30 天",
};
const HOST_NAMES: Readonly<Record<Host, string>> = { all: "全部站点", site: "主站", blog: "博客" };

interface ShellProps {
	readonly state: State;
	readonly onChange: (change: Partial<State>) => void;
}

const Door = ({ children }: { readonly children: ReactNode }) => (
	<div {...stylex.props(styles.plain, styles.door)}>
		<h1 {...stylex.props(styles.big)}>markOS</h1>
		{children}
	</div>
);

const SignIn = () => {
	const go = useMutation({ mutationFn: signIn });
	const isRefused = new URLSearchParams(location.search).has("error");
	return (
		<Door>
			<button
				type="button"
				disabled={go.isPending}
				onClick={() => {
					go.mutate();
				}}
				{...stylex.props(styles.enter)}
			>
				<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
					<path d={siGithub.path} fill="currentColor" />
				</svg>
				使用 GitHub 登录
			</button>
			{(go.isError || isRefused) && (
				<p role="alert" {...stylex.props(styles.poor)}>
					{go.isError ? "登录服务不可用，请重试" : "该账号无访问权限"}
				</p>
			)}
		</Door>
	);
};

const Inside = ({ state, onChange }: ShellProps) => {
	const Page = PAGES[state.tab];
	const leave = useMutation({ mutationFn: signOut });
	return (
		<div {...stylex.props(styles.plain, styles.frame)}>
			<aside {...stylex.props(styles.side)}>
				<a href="/" {...stylex.props(styles.item, styles.home)}>
					markOS
					<span {...stylex.props(styles.last)}>
						<Icon of={ArrowUpRight} />
					</span>
				</a>
				<nav aria-label="后台" {...stylex.props(styles.nav)}>
					{(Object.keys(TABS) as Tab[]).map((tab) => (
						<Link
							key={tab}
							to="/admin"
							search={{ ...state, tab }}
							aria-current={tab === state.tab ? "page" : undefined}
							{...stylex.props(styles.item, tab === state.tab && styles.here)}
						>
							<Icon of={ICONS[tab]} />
							{TABS[tab]}
						</Link>
					))}
				</nav>
				<button
					type="button"
					onClick={() => {
						leave.mutate();
					}}
					{...stylex.props(styles.item, styles.leave)}
				>
					<Icon of={LogOut} />
					退出登录
				</button>
			</aside>
			<div {...stylex.props(styles.main)}>
				<header {...stylex.props(styles.top)}>
					<h1 {...stylex.props(styles.title)}>{TABS[state.tab]}</h1>
					{state.tab !== "content" && (
						<div {...stylex.props(styles.tools)}>
							<Choice
								label="站点"
								names={HOST_NAMES}
								value={state.host}
								onChange={(host) => {
									onChange({ host });
								}}
							/>
							<Choice
								label="时间范围"
								names={RANGE_NAMES}
								value={state.range}
								onChange={(range) => {
									onChange({ range });
								}}
							/>
						</div>
					)}
				</header>
				{leave.isError && (
					<p role="alert" {...stylex.props(styles.poor, styles.failed)}>
						退出失败，会话仍有效，请重试
					</p>
				)}
				<div {...stylex.props(styles.page)}>
					<Page view={{ range: state.range, host: state.host }} />
				</div>
			</div>
		</div>
	);
};

const Gate = (props: ShellProps) => {
	const { isSuccess, isPending, error } = useQuery(me);
	if (isSuccess) {
		return <Inside {...props} />;
	}
	if (isPending) {
		return <Door>{undefined}</Door>;
	}
	const status = error instanceof RefusedError ? error.status : 0;
	if (status === 401) {
		return <SignIn />;
	}
	return (
		<Door>
			<p role="alert" {...stylex.props(styles.quiet)}>
				{status === 503 ? "登录服务未配置" : "无法连接服务器，请刷新重试"}
			</p>
		</Door>
	);
};

const client: QueryClient = new QueryClient({
	queryCache: new QueryCache({
		onError: (error, { queryKey }) => {
			// The session is over. The door asks again, and everything private goes from the screen.
			if (error instanceof RefusedError && error.status === 401 && queryKey[1] !== "me") {
				void client.resetQueries({ queryKey: me.queryKey });
			}
		},
	}),
	defaultOptions: {
		queries: {
			// A refusal stays one. Only a lost connection is worth another try.
			retry: (count, error) => !(error instanceof RefusedError) && count < 2,
			placeholderData: (previous: unknown) => previous,
		},
	},
});

export const Shell = (props: ShellProps) => (
	<QueryClientProvider client={client}>
		<Gate {...props} />
	</QueryClientProvider>
);

const NARROW = "@media (max-width: 860px)";

const styles = stylex.create({
	// The site's own Chinese font holds only the characters of its texts. Here there can be any.
	plain: {
		fontFamily:
			'"Geist Variable", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", system-ui, sans-serif',
		fontSize: 13,
		lineHeight: 1.5,
		userSelect: "text",
		color: look.soft,
		backgroundColor: look.page,
	},
	door: {
		display: "grid",
		alignContent: "center",
		justifyItems: "center",
		gap: 24,
		minHeight: "100svh",
	},
	big: { fontSize: 24, fontWeight: 600, letterSpacing: "-0.02em", color: look.text },
	quiet: { color: look.quiet },
	poor: { color: look.poor },
	enter: {
		display: "flex",
		alignItems: "center",
		justifyContent: "center",
		gap: 10,
		width: 260,
		height: 44,
		borderRadius: 8,
		fontSize: 14,
		fontWeight: 560,
		color: look.page,
		backgroundColor: { default: look.text, ":hover": "#fff" },
	},
	frame: {
		display: "grid",
		gridTemplateColumns: { default: "216px minmax(0, 1fr)", [NARROW]: "minmax(0, 1fr)" },
		minHeight: "100svh",
	},
	side: {
		position: { default: "sticky", [NARROW]: "fixed" },
		zIndex: 3,
		top: { default: 0, [NARROW]: "auto" },
		bottom: { default: null, [NARROW]: 0 },
		insetInline: { default: null, [NARROW]: 0 },
		display: "flex",
		flexDirection: { default: "column", [NARROW]: "row" },
		gap: 2,
		height: { default: "100svh", [NARROW]: "auto" },
		padding: { default: 10, [NARROW]: "6px 10px calc(6px + env(safe-area-inset-bottom))" },
		backgroundColor: look.page,
		borderStyle: "solid",
		borderColor: look.line,
		borderWidth: 0,
		borderInlineEndWidth: { default: 1, [NARROW]: 0 },
		borderTopWidth: { default: 0, [NARROW]: 1 },
	},
	nav: {
		display: "flex",
		flexDirection: { default: "column", [NARROW]: "row" },
		flexGrow: 1,
		gap: 2,
	},
	item: {
		display: "flex",
		flexDirection: { default: "row", [NARROW]: "column" },
		flexGrow: { default: 0, [NARROW]: 1 },
		alignItems: "center",
		gap: { default: 9, [NARROW]: 2 },
		minHeight: { default: 30, [NARROW]: 44 },
		paddingInline: 8,
		borderRadius: 6,
		fontSize: { default: 13, [NARROW]: 11 },
		fontWeight: 500,
		justifyContent: { default: "start", [NARROW]: "center" },
		color: { default: look.quiet, ":hover": look.text },
		backgroundColor: { default: null, ":hover": look.hover },
	},
	here: { color: look.text, backgroundColor: look.chosen },
	home: {
		display: { default: "flex", [NARROW]: "none" },
		marginBottom: 12,
		fontSize: 14,
		fontWeight: 600,
		color: look.text,
	},
	last: { display: "flex", marginInlineStart: "auto" },
	leave: { flexGrow: 0 },
	main: { minWidth: 0, paddingBottom: { default: 0, [NARROW]: 72 } },
	top: {
		position: { default: "sticky", [NARROW]: "static" },
		zIndex: 2,
		top: 0,
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		gap: "8px 16px",
		minHeight: 50,
		paddingBlock: 8,
		paddingInline: { default: 20, [NARROW]: 12 },
		backgroundColor: "rgb(8 9 10 / 0.86)",
		backdropFilter: "blur(12px)",
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: look.line,
	},
	title: { fontSize: 14, fontWeight: 560, color: look.text },
	tools: {
		display: "flex",
		flexWrap: "wrap",
		gap: 8,
		marginInlineStart: { default: "auto", [NARROW]: 0 },
	},
	failed: { paddingTop: 12, paddingInline: 20 },
	page: { maxWidth: 1480, marginInline: "auto", padding: { default: 20, [NARROW]: 12 } },
});
