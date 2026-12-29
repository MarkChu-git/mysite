import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { TABS, type State } from "#/client/admin.ts";
import { NAME } from "#/content/site.ts";
import { HOSTS, RANGES } from "#/domain/admin.ts";
import { Shell } from "#/ui/admin/shell.tsx";

import board from "#/ui/admin/board.css?url";

const oneOf = <T extends string>(
	names: Readonly<Record<T, unknown>>,
	value: unknown,
	other: T,
): T => (typeof value === "string" && Object.hasOwn(names, value) ? (value as T) : other);

export const Route = createFileRoute("/admin")({
	// What it shows is private, so the server draws nothing of it.
	ssr: false,
	validateSearch: (search): State => ({
		tab: oneOf(TABS, search["tab"], "visitors"),
		range: oneOf(RANGES, search["range"], "week"),
		host: oneOf(HOSTS, search["host"], "all"),
	}),
	head: () => ({
		meta: [
			{ title: "markOS 后台" },
			{ name: "description", content: `${NAME} 个人网站的后台，仅限站长登录` },
			{ name: "robots", content: "noindex" },
		],
		links: [{ rel: "stylesheet", href: board }],
	}),
	component: Admin,
});

function Admin() {
	const state = Route.useSearch();
	const navigate = useNavigate({ from: "/admin" });
	return (
		<Shell
			state={state}
			onChange={(change) => {
				void navigate({ search: { ...state, ...change }, resetScroll: false });
			}}
		/>
	);
}
