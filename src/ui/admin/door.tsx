/** What everybody sees of the admin pages: whose they are, and the two ways in. */
import * as stylex from "@stylexjs/stylex";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FingerprintPattern } from "lucide-react";
import type { ReactNode } from "react";
import { siGithub } from "simple-icons";

import { me, RefusedError, signIn } from "#/client/admin.ts";
import { hasPasskeys, unlock } from "#/client/passkeys.ts";
import { NAME } from "#/content/site.ts";
import { Button } from "@/components/base/buttons/button";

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

const GitHub = ({ className }: { readonly className?: string }) => (
	<svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
		<path d={siGithub.path} fill="currentColor" transform="translate(2 2) scale(0.8333)" />
	</svg>
);

/** Bigger than the other buttons, because they are all there is. */
const WAY = "h-11 w-full gap-1.5 rounded-xl";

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
					<Button
						leadingIcon={FingerprintPattern}
						className={WAY}
						disabled={isBusy}
						onClick={() => {
							gitHub.reset();
							passkey.mutate();
						}}
					>
						使用通行密钥登录
					</Button>
				)}
				<Button
					variant={hasPasskeys() ? "secondary" : "primary"}
					leadingIcon={GitHub}
					className={WAY}
					disabled={isBusy}
					onClick={() => {
						passkey.reset();
						gitHub.mutate();
					}}
				>
					使用 GitHub 登录
				</Button>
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
		paddingInline: 16,
	},
	card: {
		alignSelf: "center",
		display: "grid",
		justifyItems: "center",
		width: "100%",
		maxWidth: 380,
		marginInline: "auto",
		padding: "36px 24px 16px",
		borderRadius: 24,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: look.line,
		backgroundColor: look.panel,
		boxShadow: "var(--shadow-sidebar)",
	},
	title: { marginTop: 16, fontSize: 20, fontWeight: 500, lineHeight: "26px", color: look.text },
	ways: { display: "grid", gap: 8, width: "100%", marginTop: 28 },
	// Its place is kept, so that nothing jumps when there is something to say.
	problem: { minHeight: 20, marginTop: 12, textAlign: "center", color: look.poor },
	foot: { display: "grid", justifyItems: "center", paddingBlock: 24 },
	back: { color: { default: look.quiet, ":hover": look.text } },
});
