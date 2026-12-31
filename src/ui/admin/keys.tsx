/** The passkeys that open the admin pages. */
import * as stylex from "@stylexjs/stylex";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FingerprintPattern, Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import { RefusedError } from "#/client/admin.ts";
import { addPasskey, hasPasskeys, passkeys, removePasskey } from "#/client/passkeys.ts";
import { Button } from "@/components/base/buttons/button";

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

const List = () => {
	const client = useQueryClient();
	const { data, isError } = useQuery(passkeys);
	const [chosen, setChosen] = useState<string>();
	const refresh = () => client.invalidateQueries({ queryKey: passkeys.queryKey });
	const add = useMutation({ mutationFn: addPasskey, onSuccess: refresh });
	const remove = useMutation({ mutationFn: removePasskey, onSuccess: refresh });
	const error = add.error ?? remove.error;
	const problem = error ? problemOf(error) : isError ? "无法读取通行密钥，请重试" : undefined;
	return (
		<div {...stylex.props(styles.body)}>
			{data !== undefined && data.length > 0 && (
				<ul {...stylex.props(styles.list)}>
					{data.map(({ id, name, createdAt }) => (
						<li key={id} {...stylex.props(styles.key)}>
							<FingerprintPattern size={18} strokeWidth={1.75} aria-hidden="true" />
							<span {...stylex.props(styles.name)}>{name ?? "其他设备"}</span>
							{chosen === id ? (
								<Button
									variant="danger"
									size="small"
									className="ms-auto"
									disabled={remove.isPending}
									onClick={() => {
										add.reset();
										remove.mutate(id);
									}}
								>
									移除并退出其他设备
								</Button>
							) : (
								<>
									<time dateTime={createdAt} {...stylex.props(styles.since)}>
										{formatTime(createdAt)}
									</time>
									<Button
										variant="secondary"
										size="small"
										iconOnly
										leadingIcon={Trash2}
										aria-label={`移除 ${name ?? "其他设备"}`}
										onClick={() => {
											setChosen(id);
										}}
									/>
								</>
							)}
						</li>
					))}
				</ul>
			)}
			{hasPasskeys() && (
				<Button
					leadingIcon={Plus}
					disabled={add.isPending || data === undefined}
					onClick={() => {
						remove.reset();
						add.mutate();
					}}
				>
					添加此设备
				</Button>
			)}
			{problem !== undefined && (
				<p role="alert" {...stylex.props(styles.problem)}>
					{problem}
				</p>
			)}
		</div>
	);
};

export const Keys = ({
	isOpen,
	onClose,
}: {
	readonly isOpen: boolean;
	readonly onClose: () => void;
}) => (
	<Drawer title="通行密钥" label="通行密钥" isNarrow isOpen={isOpen} onClose={onClose}>
		<List />
	</Drawer>
);

const styles = stylex.create({
	body: { display: "grid", gap: 16, padding: "4px 16px 16px" },
	list: {
		borderRadius: 16,
		backgroundColor: look.panel,
		overflow: "hidden",
	},
	key: {
		display: "flex",
		alignItems: "center",
		gap: 12,
		height: 56,
		paddingInlineStart: 14,
		paddingInlineEnd: 10,
		color: look.quiet,
		borderTopWidth: { default: 1, ":first-child": 0 },
		borderTopStyle: "solid",
		borderTopColor: look.line,
	},
	name: { fontWeight: 500, color: look.text },
	since: { marginInlineStart: "auto", fontVariantNumeric: "tabular-nums" },
	problem: { textAlign: "center", color: look.poor },
});
