/** The passkeys that open the admin pages. */
import * as stylex from "@stylexjs/stylex";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FingerprintPattern, Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import { RefusedError } from "#/client/admin.ts";
import { addPasskey, hasPasskeys, passkeys, removePasskey } from "#/client/passkeys.ts";

import { Icon } from "./icons.tsx";
import { Drawer } from "./kit.tsx";
import { look } from "./look.stylex.ts";
import { formatTime } from "./words.ts";

const problemOf = (error: Error): string => {
	if (error instanceof RefusedError) {
		return error.status === 403 ? "登录已超过 24 小时，请重新登录后再添加" : "操作失败，请重试";
	}
	switch (error.name) {
		case "InvalidStateError": {
			return "此设备已添加";
		}
		case "NotAllowedError": {
			return "验证未完成";
		}
		default: {
			return "此设备不支持通行密钥";
		}
	}
};

export const Keys = ({ onClose }: { readonly onClose: () => void }) => {
	const client = useQueryClient();
	const { data, isError } = useQuery(passkeys);
	const [chosen, setChosen] = useState<string>();
	const refresh = () => client.invalidateQueries({ queryKey: passkeys.queryKey });
	const add = useMutation({ mutationFn: addPasskey, onSuccess: refresh });
	const remove = useMutation({ mutationFn: removePasskey, onSuccess: refresh });
	const error = add.error ?? remove.error;
	const problem = error ? problemOf(error) : isError ? "无法读取通行密钥，请重试" : undefined;
	return (
		<Drawer title="通行密钥" label="通行密钥" isNarrow onClose={onClose}>
			<div {...stylex.props(styles.body)}>
				{data !== undefined && data.length > 0 && (
					<ul {...stylex.props(styles.list)}>
						{data.map(({ id, name, createdAt }) => (
							<li key={id} {...stylex.props(styles.key)}>
								<FingerprintPattern size={18} strokeWidth={1.75} aria-hidden="true" />
								<span {...stylex.props(styles.name)}>{name ?? "其他设备"}</span>
								{chosen === id ? (
									<button
										type="button"
										disabled={remove.isPending}
										onClick={() => {
											add.reset();
											remove.mutate(id);
										}}
										{...stylex.props(styles.sure)}
									>
										移除并退出其他设备
									</button>
								) : (
									<>
										<time dateTime={createdAt} {...stylex.props(styles.since)}>
											{formatTime(createdAt)}
										</time>
										<button
											type="button"
											aria-label={`移除 ${name ?? "其他设备"}`}
											onClick={() => {
												setChosen(id);
											}}
											{...stylex.props(styles.remove)}
										>
											<Icon of={Trash2} />
										</button>
									</>
								)}
							</li>
						))}
					</ul>
				)}
				{hasPasskeys() && (
					<button
						type="button"
						disabled={add.isPending || data === undefined}
						onClick={() => {
							remove.reset();
							add.mutate();
						}}
						{...stylex.props(styles.add)}
					>
						<Icon of={Plus} />
						添加此设备
					</button>
				)}
				{problem !== undefined && (
					<p role="alert" {...stylex.props(styles.problem)}>
						{problem}
					</p>
				)}
			</div>
		</Drawer>
	);
};

const styles = stylex.create({
	body: { display: "grid", gap: 12, padding: 16 },
	list: {
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: look.line,
		borderRadius: 10,
		overflow: "hidden",
	},
	key: {
		display: "flex",
		alignItems: "center",
		gap: 12,
		height: 52,
		paddingInlineStart: 14,
		paddingInlineEnd: 10,
		color: look.quiet,
		borderTopWidth: { default: 1, ":first-child": 0 },
		borderTopStyle: "solid",
		borderTopColor: look.line,
	},
	name: { fontWeight: 560, color: look.text },
	since: { marginInlineStart: "auto", fontVariantNumeric: "tabular-nums" },
	remove: {
		display: "grid",
		placeItems: "center",
		width: 32,
		height: 32,
		borderRadius: 6,
		color: { default: look.quiet, ":hover": look.poor },
		backgroundColor: { default: null, ":hover": look.hover },
	},
	sure: {
		height: 32,
		marginInlineStart: "auto",
		paddingInline: 12,
		borderRadius: 6,
		fontWeight: 560,
		color: look.poor,
		backgroundColor: {
			default: "rgb(235 87 87 / 0.14)",
			":hover": "rgb(235 87 87 / 0.22)",
		},
	},
	add: {
		display: "flex",
		alignItems: "center",
		justifyContent: "center",
		gap: 8,
		height: 40,
		borderRadius: 8,
		fontWeight: 560,
		color: look.text,
		opacity: { default: 1, ":disabled": 0.5 },
		backgroundColor: { default: look.chosen, ":hover": "rgb(255 255 255 / 0.12)" },
	},
	problem: { textAlign: "center", color: look.poor },
});
