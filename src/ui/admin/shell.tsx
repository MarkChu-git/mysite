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
	ChartNoAxesColumn,
	KeyRound,
	LogOut,
	ScanSearch,
	type LucideIcon,
} from "lucide-react";
import { useState } from "react";

import { me, RefusedError, signOut, TABS, type State, type Tab } from "#/client/admin.ts";
import type { Host, Range } from "#/domain/admin.ts";

import { Door, SignIn } from "./door.tsx";
import { Health } from "./health.tsx";
import { Icon } from "./icons.tsx";
import { Keys } from "./keys.tsx";
import { Choice } from "./kit.tsx";
import { look } from "./look.stylex.ts";
import { SearchPage } from "./search.tsx";
import { Visitors } from "./visitors.tsx";

const PAGES = { visitors: Visitors, health: Health, seo: SearchPage } as const;
const ICONS: Readonly<Record<Tab, LucideIcon>> = {
	visitors: ChartNoAxesColumn,
	health: Activity,
	seo: ScanSearch,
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

const Inside = ({ state, onChange }: ShellProps) => {
	const Page = PAGES[state.tab];
	const leave = useMutation({ mutationFn: signOut });
	const [hasKeys, setHasKeys] = useState(false);
	return (
		<div {...stylex.props(styles.frame)}>
			<aside {...stylex.props(styles.side)}>
				<a href="/" {...stylex.props(styles.item, styles.home)}>
					<img src="/icon.svg" alt="" width="28" height="28" />
					markOS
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
						setHasKeys(true);
					}}
					{...stylex.props(styles.item, styles.leave)}
				>
					<Icon of={KeyRound} />
					通行密钥
				</button>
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
			<Keys
				isOpen={hasKeys}
				onClose={() => {
					setHasKeys(false);
				}}
			/>
			<div {...stylex.props(styles.main)}>
				<header {...stylex.props(styles.top)}>
					<h1 {...stylex.props(styles.title)}>{TABS[state.tab]}</h1>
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
		<div {...stylex.props(styles.plain)}>
			<Gate {...props} />
		</div>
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
	quiet: { color: look.quiet },
	poor: { color: look.poor },
	frame: {
		display: "grid",
		gridTemplateColumns: { default: "256px minmax(0, 1fr)", [NARROW]: "minmax(0, 1fr)" },
		minHeight: "100svh",
	},
	side: {
		position: { default: "sticky", [NARROW]: "fixed" },
		zIndex: 3,
		top: { default: 12, [NARROW]: "auto" },
		bottom: { default: null, [NARROW]: "calc(8px + env(safe-area-inset-bottom))" },
		insetInline: { default: null, [NARROW]: 8 },
		display: "flex",
		flexDirection: { default: "column", [NARROW]: "row" },
		gap: 4,
		height: { default: "calc(100svh - 24px)", [NARROW]: "auto" },
		marginInlineStart: { default: 12, [NARROW]: 0 },
		padding: { default: 11, [NARROW]: 5 },
		backgroundColor: look.panel,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: look.line,
		borderRadius: 24,
		boxShadow: "var(--shadow-sidebar)",
	},
	nav: {
		display: "flex",
		flexDirection: { default: "column", [NARROW]: "row" },
		flexGrow: 1,
		gap: 4,
	},
	item: {
		display: "flex",
		flexDirection: { default: "row", [NARROW]: "column" },
		flexGrow: { default: 0, [NARROW]: 1 },
		alignItems: "center",
		gap: { default: 8, [NARROW]: 2 },
		minHeight: { default: 36, [NARROW]: 48 },
		paddingInline: 8,
		borderRadius: { default: 10, [NARROW]: 18 },
		fontSize: { default: 14, [NARROW]: 11 },
		fontWeight: 500,
		justifyContent: { default: "start", [NARROW]: "center" },
		color: { default: look.quiet, ":hover": look.text },
		backgroundColor: { default: null, ":hover": look.raised },
		transitionProperty: "background-color, color",
		transitionDuration: "150ms",
	},
	here: {
		color: { default: "#fff", ":hover": "#fff" },
		backgroundImage: "linear-gradient(var(--color-accent-500), var(--color-accent-600))",
		boxShadow: "var(--shadow-nav-selected)",
	},
	home: {
		display: { default: "flex", [NARROW]: "none" },
		minHeight: 40,
		marginBottom: 12,
		fontSize: 16,
		color: look.text,
		backgroundColor: null,
	},
	leave: { flexGrow: 0 },
	main: { minWidth: 0, paddingBottom: { default: 0, [NARROW]: 76 } },
	top: {
		position: { default: "sticky", [NARROW]: "static" },
		zIndex: 2,
		top: 0,
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		gap: "12px 16px",
		minHeight: 64,
		paddingBlock: 12,
		paddingInline: { default: 20, [NARROW]: 12 },
		backgroundColor: "color-mix(in srgb, var(--color-background-full) 88%, transparent)",
		backdropFilter: "blur(12px)",
	},
	title: { fontSize: 20, fontWeight: 500, lineHeight: "26px", color: look.text },
	tools: {
		display: "flex",
		flexWrap: "wrap",
		gap: { default: 8, [NARROW]: 6 },
		marginInlineStart: { default: "auto", [NARROW]: 0 },
	},
	failed: { paddingTop: 12, paddingInline: 20 },
	page: {
		maxWidth: 1480,
		marginInline: "auto",
		padding: { default: "4px 20px 20px", [NARROW]: "0 12px 12px" },
	},
});
