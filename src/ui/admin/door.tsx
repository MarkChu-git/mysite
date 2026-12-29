/** What everybody sees of the admin pages: whose they are, and the two ways in. */
import * as stylex from "@stylexjs/stylex";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FingerprintPattern } from "lucide-react";
import type { ReactNode } from "react";
import { siGithub } from "simple-icons";

import { me, RefusedError, signIn } from "#/client/admin.ts";
import { hasPasskeys, unlock } from "#/client/passkeys.ts";
import { NAME } from "#/content/site.ts";

import { look } from "./look.stylex.ts";

export const Door = ({ children }: { readonly children: ReactNode }) => (
	<div {...stylex.props(styles.door)}>
		<div {...stylex.props(styles.card)}>
			<img src="/icon.svg" alt="" width="48" height="48" />
			<h1 {...stylex.props(styles.title)}>markOS 后台</h1>
			{children}
		</div>
		<footer {...stylex.props(styles.foot)}>
			<a href="/" {...stylex.props(styles.back)}>
				{NAME} 的个人网站
			</a>
		</footer>
	</div>
);

const problemOf = (error: Error): string => {
	if (error instanceof RefusedError) {
		return error.status === 401 ? "该通行密钥已失效，请使用 GitHub 登录" : "登录服务不可用，请重试";
	}
	// The browser says the same when somebody changes their mind and when it has no passkey.
	return error.name === "NotAllowedError" ? "验证未完成" : "登录服务不可用，请重试";
};

export const SignIn = () => {
	const client = useQueryClient();
	const passkey = useMutation({
		mutationFn: unlock,
		onSuccess: () => client.resetQueries({ queryKey: me.queryKey }),
	});
	const gitHub = useMutation({ mutationFn: signIn });
	const isBusy = passkey.isPending || gitHub.isPending;
	const isRefused = new URLSearchParams(location.search).has("error");
	const error = passkey.error ?? gitHub.error;
	const problem = error ? problemOf(error) : isRefused ? "该账号无访问权限" : undefined;
	return (
		<Door>
			<div {...stylex.props(styles.ways)}>
				{hasPasskeys() && (
					<button
						type="button"
						disabled={isBusy}
						onClick={() => {
							gitHub.reset();
							passkey.mutate();
						}}
						{...stylex.props(styles.way, styles.first)}
					>
						<FingerprintPattern size={17} strokeWidth={2} aria-hidden="true" />
						使用通行密钥登录
					</button>
				)}
				<button
					type="button"
					disabled={isBusy}
					onClick={() => {
						passkey.reset();
						gitHub.mutate();
					}}
					{...stylex.props(styles.way, hasPasskeys() ? styles.second : styles.first)}
				>
					<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
						<path d={siGithub.path} fill="currentColor" />
					</svg>
					使用 GitHub 登录
				</button>
			</div>
			<p role="alert" {...stylex.props(styles.problem)}>
				{problem}
			</p>
		</Door>
	);
};

const styles = stylex.create({
	door: {
		display: "grid",
		gridTemplateRows: "1fr auto",
		minHeight: "100svh",
		paddingInline: 24,
		backgroundImage:
			"radial-gradient(60rem 30rem at 50% -8rem, rgb(255 255 255 / 0.055), transparent)",
	},
	card: {
		display: "grid",
		alignContent: "center",
		justifyItems: "center",
		width: "100%",
		maxWidth: 320,
		marginInline: "auto",
	},
	title: {
		marginTop: 20,
		fontSize: 22,
		fontWeight: 600,
		letterSpacing: "-0.015em",
		color: look.text,
	},
	ways: { display: "grid", gap: 10, width: "100%", marginTop: 32 },
	way: {
		display: "flex",
		alignItems: "center",
		justifyContent: "center",
		gap: 10,
		width: "100%",
		height: 46,
		borderRadius: 10,
		borderWidth: 1,
		borderStyle: "solid",
		fontSize: 14,
		fontWeight: 560,
		transitionProperty: "background-color, border-color, opacity",
		transitionDuration: "140ms",
		opacity: { default: 1, ":disabled": 0.5 },
	},
	first: {
		color: look.page,
		borderColor: "transparent",
		backgroundColor: { default: look.text, ":hover": "#fff" },
	},
	second: {
		color: look.text,
		borderColor: { default: "rgb(255 255 255 / 0.11)", ":hover": "rgb(255 255 255 / 0.18)" },
		backgroundColor: { default: look.hover, ":hover": look.chosen },
	},
	// Its place is kept, so that nothing jumps when there is something to say.
	problem: { minHeight: 20, marginTop: 16, textAlign: "center", color: look.poor },
	foot: { display: "grid", justifyItems: "center", paddingBlock: 24 },
	back: { color: { default: look.quiet, ":hover": look.text } },
});
