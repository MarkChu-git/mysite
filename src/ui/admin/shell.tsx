import * as stylex from "@stylexjs/stylex";
import {
	QueryCache,
	QueryClient,
	QueryClientProvider,
	useMutation,
	useQuery,
} from "@tanstack/react-query";
import type { ReactNode } from "react";

import { me, RefusedError, signIn, signOut, TABS, type State } from "#/client/admin.ts";
import type { Host, Range } from "#/domain/admin.ts";

import { color } from "../tokens.stylex.ts";
import { page } from "../type.ts";
import { Content } from "./content.tsx";
import { Health } from "./health.tsx";
import { SearchPage } from "./search.tsx";
import { Visitors } from "./visitors.tsx";

const PAGES = { visitors: Visitors, health: Health, seo: SearchPage, content: Content } as const;

const RANGE_NAMES: Readonly<Record<Range, string>> = {
	day: "24 小时",
	week: "7 天",
	month: "30 天",
};
const HOST_NAMES: Readonly<Record<Host, string>> = { all: "全部", site: "主站", blog: "博客" };

interface ShellProps {
	readonly state: State;
	readonly onChange: (change: Partial<State>) => void;
}

interface ChoiceProps<T extends string> {
	readonly label: string;
	readonly names: Readonly<Record<T, string>>;
	readonly value: T;
	readonly onChange: (value: T) => void;
}

const Choice = <T extends string>({ label, names, value, onChange }: ChoiceProps<T>) => (
	<div role="group" aria-label={label} {...stylex.props(styles.group)}>
		{(Object.keys(names) as T[]).map((one) => (
			<button
				key={one}
				type="button"
				aria-pressed={one === value}
				onClick={() => {
					onChange(one);
				}}
				{...stylex.props(styles.button, one === value && styles.chosen)}
			>
				{names[one]}
			</button>
		))}
	</div>
);

const Door = ({ children }: { readonly children: ReactNode }) => (
	<div {...stylex.props(page.column, styles.plain, styles.door)}>
		<h1 {...stylex.props(styles.big)}>后台</h1>
		{children}
	</div>
);

const SignIn = () => {
	const go = useMutation({ mutationFn: signIn });
	const isRefused = new URLSearchParams(location.search).has("error");
	return (
		<Door>
			{isRefused && (
				<p role="alert" {...stylex.props(styles.quiet)}>
					没有登录成功，只有站长的 GitHub 账号能进来
				</p>
			)}
			{go.isError && (
				<p role="alert" {...stylex.props(styles.quiet)}>
					连不上登录服务，再试一次
				</p>
			)}
			<button
				type="button"
				disabled={go.isPending}
				onClick={() => {
					go.mutate();
				}}
				{...stylex.props(styles.enter)}
			>
				用 GitHub 登录
			</button>
		</Door>
	);
};

const Inside = ({ state, onChange }: ShellProps) => {
	const Page = PAGES[state.tab];
	const leave = useMutation({ mutationFn: signOut });
	return (
		<div {...stylex.props(page.column, styles.plain, styles.inside)}>
			<header {...stylex.props(styles.bar)}>
				<h1 {...stylex.props(styles.name)}>
					<a href="/">markOS</a>
				</h1>
				<Choice
					label="页面"
					names={TABS}
					value={state.tab}
					onChange={(tab) => {
						onChange({ tab });
					}}
				/>
				<button
					type="button"
					onClick={() => {
						leave.mutate();
					}}
					{...stylex.props(styles.button, styles.leave)}
				>
					退出
				</button>
			</header>
			{leave.isError && <p role="alert">没有退出成功，你还是登录状态，再试一次</p>}
			{state.tab !== "content" && (
				<div {...stylex.props(styles.bar)}>
					<Choice
						label="时间"
						names={RANGE_NAMES}
						value={state.range}
						onChange={(range) => {
							onChange({ range });
						}}
					/>
					<Choice
						label="网站"
						names={HOST_NAMES}
						value={state.host}
						onChange={(host) => {
							onChange({ host });
						}}
					/>
				</div>
			)}
			<Page view={{ range: state.range, host: state.host }} />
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
				{status === 503 ? "登录还没配置好" : "连不上服务器，刷新再试"}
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

const styles = stylex.create({
	// The site's own Chinese font holds only the characters of its texts. Here there can be any.
	plain: {
		fontFamily:
			'"Geist Variable", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", system-ui, sans-serif',
		userSelect: "text",
	},
	door: {
		display: "grid",
		alignContent: "center",
		justifyItems: "start",
		gap: "1.25rem",
		minHeight: "100svh",
	},
	big: { fontSize: "2.5rem", fontWeight: 660, lineHeight: 1.2 },
	quiet: { color: color.quiet },
	enter: {
		minHeight: "2.75rem",
		paddingInline: "1.5rem",
		borderRadius: 999,
		fontWeight: 620,
		color: color.page,
		backgroundColor: color.text,
	},
	inside: { display: "grid", alignContent: "start", gap: "1rem", paddingBlock: "1.25rem 4rem" },
	bar: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.75rem 1.5rem" },
	name: { fontSize: "1.125rem", fontWeight: 660 },
	leave: { marginInlineStart: "auto" },
	group: {
		display: "flex",
		flexWrap: "wrap",
		gap: 2,
		padding: 3,
		borderRadius: 12,
		backgroundColor: color.raised,
	},
	button: {
		minHeight: "2.25rem",
		paddingInline: "0.875rem",
		borderRadius: 9,
		fontSize: "0.875rem",
		color: { default: color.quiet, ":hover": color.text },
	},
	chosen: { color: color.text, backgroundColor: color.line },
});
