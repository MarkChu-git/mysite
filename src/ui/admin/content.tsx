/** The editor of the site's own texts, projects and links. */
import * as stylex from "@stylexjs/stylex";
import { useForm, useSelector } from "@tanstack/react-form";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useBlocker } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, ChevronDown, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useId, useMemo, useReducer, useState, type ReactNode } from "react";

import { content as query, loadDesk, publish, RefusedError, restore } from "#/client/admin.ts";
import { chineseIn, covers } from "#/domain/characters.ts";
import {
	differences,
	editsOf,
	LINK_KEYS,
	merge,
	problemsIn,
	TEXT_KEYS,
} from "#/domain/content-rules.ts";
import {
	LANGUAGES,
	partsOf,
	type Content as Words,
	type Desk,
	type Edits,
	type Language,
	type Project,
} from "#/domain/content.ts";
import { canSave, firstDraft, nextDraft } from "#/domain/revisions.ts";

import { Figure } from "../figures.tsx";
import { LANGUAGE_NAMES, LINK_NAMES, sayField, sayProblem, TEXT_NAMES } from "./content-words.ts";
import { Icon } from "./icons.tsx";
import { Badge, Loaded, Panel } from "./kit.tsx";
import { look } from "./look.stylex.ts";
import { formatTime } from "./words.ts";

/** The characters that the site's own Chinese font does not have. The browser knows what it has. */
const missingIn = (text: string): readonly string[] => {
	const ranges = [...document.fonts]
		.filter(({ family }) => family.includes("Source Han Sans"))
		.map(({ unicodeRange }) => unicodeRange);
	return ranges.length === 0
		? []
		: chineseIn(text).filter((character) => !ranges.some((range) => covers(range, character)));
};

interface FieldProps {
	readonly label: string;
	readonly value: string;
	readonly onChange: (value: string) => void;
	readonly onBlur?: () => void;
	readonly error: string | undefined;
	/** The language that is written here. Addresses have none. */
	readonly language?: Language;
	readonly isLong?: boolean;
}

const TextField = ({
	label,
	value,
	onChange,
	onBlur,
	error,
	language,
	isLong = false,
}: FieldProps) => {
	const id = useId();
	const missing = language === undefined ? [] : missingIn(value);
	const field = {
		id,
		value,
		onBlur,
		"aria-invalid": error !== undefined,
		"aria-describedby": `${id}-notes`,
		spellCheck: language === "en",
		...(language !== undefined && { lang: language }),
		...stylex.props(styles.input, isLong && styles.long, error !== undefined && styles.wrong),
	};
	return (
		<div {...stylex.props(styles.field)}>
			<label htmlFor={id} {...stylex.props(styles.label)}>
				{label}
			</label>
			{isLong ? (
				<textarea
					{...field}
					rows={4}
					onChange={({ target }) => {
						onChange(target.value);
					}}
				/>
			) : (
				<input
					{...field}
					type="text"
					autoComplete="off"
					onChange={({ target }) => {
						onChange(target.value);
					}}
				/>
			)}
			<div id={`${id}-notes`} {...stylex.props(styles.notes)}>
				{error !== undefined && <p {...stylex.props(styles.error)}>{error}</p>}
				{missing.length > 0 && (
					<p {...stylex.props(styles.advice)}>字体缺少字形：{missing.join("")}</p>
				)}
			</div>
		</div>
	);
};

/** English and Chinese next to each other. */
const Pair = ({ children }: { readonly children: ReactNode }) => (
	<div {...stylex.props(styles.pair)}>{children}</div>
);

interface PreviewProps {
	readonly language: Language;
	readonly label: string;
	readonly text: string;
}

/** The text as visitors read it, in the site's own font. What they can press is underlined. */
const Preview = ({ language, label, text }: PreviewProps) => {
	const parts = partsOf(text);
	return (
		<figure aria-label={label}>
			<p lang={language} {...stylex.props(styles.text)}>
				{parts.map((part, index) => {
					const before = parts[index - 1];
					const isMarked = before?.type === "markup-start";
					return part.type === "text" ? (
						// oxlint-disable-next-line react/no-array-index-key -- a piece is nothing but its place
						<span key={index} {...stylex.props(isMarked && styles.marked)}>
							{part.value}
						</span>
					) : undefined;
				})}
			</p>
		</figure>
	);
};

const versionOf = (revision: number): string => (revision === 0 ? "初始版本" : `v${revision}`);

/** Fields, and what they say in one version. */
const Said = ({
	content,
	fields,
}: {
	readonly content: Words;
	readonly fields: readonly string[];
}) => (
	<dl {...stylex.props(styles.said)}>
		{fields.map((field) => {
			const { name, value } = sayField(content, field);
			return (
				<div key={field}>
					<dt {...stylex.props(styles.quiet)}>{name}</dt>
					<dd>{value}</dd>
				</div>
			);
		})}
	</dl>
);

interface HistoryProps {
	readonly desk: Desk;
	/** Whether there is something that a restored revision would cover. */
	readonly isBusy: boolean;
	readonly onRestore: (revision: number, content: Words) => void;
}

/** What was published before. Everything here can come back, and coming back is a new revision. */
const History = ({ desk, isBusy, onRestore }: HistoryProps) => {
	const { base, history, revision: latest } = desk;
	/** The changes of a revision, as far as the list goes back. */
	const editsAt = (revision: number): Edits | null | undefined =>
		revision === 0 ? {} : history.find((one) => one.revision === revision)?.edits;
	const changesIn = (revision: number, edits: Edits) => {
		const before = editsAt(revision - 1);
		const content = merge(base, edits);
		return (
			<Said content={content} fields={before ? differences(merge(base, before), content) : []} />
		);
	};
	const button = (revision: number, name: string) => {
		const edits = editsAt(revision);
		return (
			edits && (
				<button
					type="button"
					aria-label={`恢复 ${name}`}
					title="恢复"
					disabled={isBusy}
					onClick={() => {
						onRestore(revision, merge(base, edits));
					}}
					{...stylex.props(styles.sign)}
				>
					<Icon of={RotateCcw} />
				</button>
			)
		);
	};
	return (
		<Panel title="版本历史" isFlush>
			<ol {...stylex.props(styles.list)}>
				{history.map(({ revision, at, restores, edits }) => (
					<li key={revision} {...stylex.props(styles.version)}>
						<div {...stylex.props(styles.what)}>
							<p {...stylex.props(styles.row)}>
								<strong {...stylex.props(styles.strong)}>v{revision}</strong>
								{formatTime(at)}
								{revision === latest && <Badge tone="good">当前</Badge>}
								{restores !== null && <Badge>恢复自 {versionOf(restores)}</Badge>}
								{edits === null && <Badge>不兼容</Badge>}
							</p>
							{edits !== null && (
								<details>
									<summary {...stylex.props(styles.quiet)}>更改</summary>
									{changesIn(revision, edits)}
								</details>
							)}
						</div>
						{revision !== latest && button(revision, versionOf(revision))}
					</li>
				))}
				<li {...stylex.props(styles.version)}>
					<p {...stylex.props(styles.row)}>
						<strong {...stylex.props(styles.strong)}>{versionOf(0)}</strong>
						{latest === 0 && <Badge tone="good">当前</Badge>}
					</p>
					{latest !== 0 && button(0, versionOf(0))}
				</li>
			</ol>
		</Panel>
	);
};

/** A question that comes up by itself takes the keyboard with it. */
const focus = (node: HTMLElement | null) => {
	node?.focus();
};

const wordsOf = ({ base, edits }: Desk): Words => merge(base, edits);

/** A project that nobody has filled in yet. Its drawing comes from its id. */
const newProject = (): Project => ({
	id: `new-${crypto.randomUUID().slice(0, 8)}`,
	name: "",
	href: "https://",
	about: { en: "", zh: "" },
	isShown: true,
});

type Outcome = "published" | "moved" | "signed-out" | "outdated" | "failed";
const OUTCOMES: Readonly<Record<Outcome, string>> = {
	published: "已发布，约 1 分钟后生效",
	moved: "已有更新的版本发布，恢复未执行",
	"signed-out": "会话已过期，更改已保留，",
	outdated: "站点已更新，请复制更改后刷新",
	failed: "发布失败，更改已保留，请重试",
};

const outcomeOf = (error: unknown): Outcome => {
	const status = error instanceof RefusedError ? error.status : 0;
	return status === 401 ? "signed-out" : status === 400 || status === 422 ? "outdated" : "failed";
};

/** What is to be published: the text in the editor, or an older revision. */
interface Job {
	readonly words: Words;
	readonly restores?: number;
}

const Editor = ({ first }: { readonly first: Desk }) => {
	const [desk, setDesk] = useState(first);
	const [draft, tell] = useReducer(nextDraft, first.revision, firstDraft);
	const [outcome, setOutcome] = useState<Outcome>();
	/** What somebody else published in the meantime. */
	const [newer, setNewer] = useState<Desk>();
	const published = useMemo(() => wordsOf(desk), [desk]);
	/** What the editor was filled with last. It changes only when everything in it may go. */
	const [start, setStart] = useState(published);
	const form = useForm({ defaultValues: start });
	const words = useSelector(form.store, ({ values }) => values);
	const problems = useMemo(
		() =>
			new Map(problemsIn(words, desk.base).map((problem) => [problem.path, sayProblem(problem)])),
		[words, desk.base],
	);
	const changes = differences(published, words);
	const isChanged = changes.length > 0;

	const open = (next: Desk) => {
		setDesk(next);
		setNewer(undefined);
		setStart(wordsOf(next));
		form.reset(wordsOf(next));
	};

	const send = useMutation({
		mutationFn: ({ words: wanted, restores }: Job) =>
			restores === undefined
				? publish(draft.from, editsOf(desk.base, wanted))
				: restore(draft.from, restores),
		onMutate: () => {
			setOutcome(undefined);
			tell({ type: "sent" });
		},
		onSuccess: (next) => {
			open(next);
			tell({ type: "saved", revision: next.revision });
			setOutcome("published");
		},
		onError: async (error, { words: wanted, restores }) => {
			try {
				if (!(error instanceof RefusedError) || error.status !== 409) {
					throw error;
				}
				// Not through the cache, where the end of the session would close the editor.
				const latest = await loadDesk();
				const isSame = differences(wordsOf(latest), wanted).length === 0;
				tell({ type: "refused", revision: latest.revision, isSame });
				if (isSame) {
					// Our own save, whose answer was lost.
					open(latest);
					setOutcome("published");
				} else if (restores !== undefined) {
					// Nothing was written here, so nothing gets lost.
					tell({ type: "opened", revision: latest.revision });
					open(latest);
					setOutcome("moved");
				} else {
					setNewer(latest);
				}
			} catch (error_) {
				tell({ type: "failed" });
				setOutcome(outcomeOf(error_));
			}
		},
	});

	const leaving = useBlocker({
		shouldBlockFn: () => isChanged,
		enableBeforeUnload: isChanged,
		withResolver: true,
	});

	const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
	const toggle = (id: string) => {
		setOpened((ids) =>
			ids.has(id) ? new Set([...ids].filter((one) => one !== id)) : new Set([...ids, id]),
		);
	};
	const isReady = canSave(draft);
	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				if (isReady && problems.size === 0 && (isChanged || !desk.isShown)) {
					send.mutate({ words });
				}
			}}
			{...stylex.props(styles.form)}
		>
			{!desk.isShown && (
				<p role="alert" {...stylex.props(styles.warning)}>
					已发布的内容与当前站点不兼容，访客看到的是初始版本，请修正后重新发布
				</p>
			)}
			<fieldset disabled={draft.isSending} {...stylex.props(styles.fields)}>
				<Panel title={TEXT_NAMES.summary}>
					<Pair>
						{LANGUAGES.map((language) => (
							<form.Field key={language} name={`texts.${language}.summary`}>
								{({ name, state, handleChange, handleBlur }) => (
									<TextField
										label={LANGUAGE_NAMES[language]}
										language={language}
										isLong
										value={state.value}
										onChange={handleChange}
										onBlur={handleBlur}
										error={problems.get(name)}
									/>
								)}
							</form.Field>
						))}
					</Pair>
				</Panel>
				<Panel title="标题与说明">
					<div {...stylex.props(styles.pairs)}>
						{TEXT_KEYS.filter((key) => key !== "summary").map((key) => (
							<Pair key={key}>
								{LANGUAGES.map((language) => (
									<form.Field key={language} name={`texts.${language}.${key}`}>
										{({ name, state, handleChange, handleBlur }) => (
											<TextField
												label={`${TEXT_NAMES[key]}（${LANGUAGE_NAMES[language]}）`}
												language={language}
												value={state.value}
												onChange={handleChange}
												onBlur={handleBlur}
												error={problems.get(name)}
											/>
										)}
									</form.Field>
								))}
							</Pair>
						))}
					</div>
				</Panel>
				<Panel
					title="项目"
					count={String(words.projects.length)}
					isFlush
					tools={
						<button
							type="button"
							onClick={() => {
								const project = newProject();
								form.setFieldValue("projects", (all) => [project, ...all]);
								toggle(project.id);
							}}
							{...stylex.props(styles.button)}
						>
							<Icon of={Plus} />
							新建项目
						</button>
					}
				>
					<form.Field name="projects" mode="array">
						{(list) => (
							<>
								{problems.has("projects") && (
									<p role="alert" {...stylex.props(styles.error, styles.many)}>
										{problems.get("projects")}
									</p>
								)}
								<ol aria-label="项目">
									{list.state.value.map(({ id, name, href, isShown }, index) => {
										const isOwn = !desk.base.projects.some((project) => project.id === id);
										const called = name.trim() || "新项目";
										const isOpen =
											opened.has(id) ||
											[...problems.keys()].some((path) => path.startsWith(`projects[${index}]`));
										return (
											<li key={id} aria-label={called} {...stylex.props(styles.project)}>
												<div {...stylex.props(styles.line)}>
													<button
														type="button"
														aria-label={`编辑 ${called}`}
														aria-expanded={isOpen}
														onClick={() => {
															toggle(id);
														}}
														{...stylex.props(styles.open)}
													>
														<span {...stylex.props(styles.figure, !isShown && styles.hidden)}>
															<Figure id={id} />
														</span>
														<span {...stylex.props(styles.names)}>
															<strong {...stylex.props(styles.strong)}>{called}</strong>
															<span {...stylex.props(styles.quiet, styles.short)}>
																{href.replace(/^https:\/\//u, "")}
															</span>
														</span>
														<span {...stylex.props(styles.arrow, isOpen && styles.up)}>
															<Icon of={ChevronDown} />
														</span>
													</button>
													<button
														type="button"
														aria-label={`上移 ${called}`}
														title="上移"
														disabled={index === 0}
														onClick={() => {
															list.swapValues(index, index - 1);
														}}
														{...stylex.props(styles.sign)}
													>
														<Icon of={ArrowUp} />
													</button>
													<button
														type="button"
														aria-label={`下移 ${called}`}
														title="下移"
														disabled={index === list.state.value.length - 1}
														onClick={() => {
															list.swapValues(index, index + 1);
														}}
														{...stylex.props(styles.sign)}
													>
														<Icon of={ArrowDown} />
													</button>
													{isOwn && (
														<button
															type="button"
															aria-label={`删除 ${called}`}
															title="删除"
															onClick={() => {
																list.removeValue(index);
															}}
															{...stylex.props(styles.sign)}
														>
															<Icon of={Trash2} />
														</button>
													)}
													<form.Field name={`projects[${index}].isShown`}>
														{(field) => (
															<input
																type="checkbox"
																role="switch"
																aria-checked={field.state.value}
																aria-label="显示"
																title="显示"
																checked={field.state.value}
																onChange={({ target }) => {
																	field.handleChange(target.checked);
																}}
																{...stylex.props(styles.switch)}
															/>
														)}
													</form.Field>
												</div>
												{isOpen && (
													<div {...stylex.props(styles.about)}>
														<Pair>
															<form.Field name={`projects[${index}].name`}>
																{(field) => (
																	<TextField
																		label="名称"
																		value={field.state.value}
																		onChange={field.handleChange}
																		error={
																			problems.get(field.name) ??
																			problems.get(`projects[${index}].id`)
																		}
																	/>
																)}
															</form.Field>
															<form.Field name={`projects[${index}].href`}>
																{(field) => (
																	<TextField
																		label="URL"
																		value={field.state.value}
																		onChange={field.handleChange}
																		error={problems.get(field.name)}
																	/>
																)}
															</form.Field>
															{LANGUAGES.map((language) => (
																<form.Field
																	key={language}
																	name={`projects[${index}].about.${language}`}
																>
																	{(field) => (
																		<TextField
																			label={`简介（${LANGUAGE_NAMES[language]}）`}
																			language={language}
																			value={field.state.value}
																			onChange={field.handleChange}
																			error={problems.get(field.name)}
																		/>
																	)}
																</form.Field>
															))}
														</Pair>
													</div>
												)}
											</li>
										);
									})}
								</ol>
							</>
						)}
					</form.Field>
				</Panel>
				<Panel title="链接">
					<Pair>
						{LINK_KEYS.map((key) => (
							<form.Field key={key} name={`links.${key}`}>
								{({ name, state, handleChange, handleBlur }) => (
									<TextField
										label={LINK_NAMES[key]}
										value={state.value}
										onChange={handleChange}
										onBlur={handleBlur}
										error={problems.get(name)}
									/>
								)}
							</form.Field>
						))}
					</Pair>
				</Panel>
			</fieldset>
			<div {...stylex.props(styles.rail)}>
				<Panel title="预览">
					<div {...stylex.props(styles.previews)}>
						{LANGUAGES.map((language) => (
							<Preview
								key={language}
								language={language}
								label={`${LANGUAGE_NAMES[language]}预览`}
								text={words.texts[language].summary}
							/>
						))}
					</div>
				</Panel>
				<History
					desk={desk}
					isBusy={isChanged || !isReady}
					onRestore={(restores, wanted) => {
						send.mutate({ words: wanted, restores });
					}}
				/>
			</div>
			<div {...stylex.props(styles.bar)}>
				{newer && draft.newer !== undefined && (
					<div role="alert" {...stylex.props(styles.newer)}>
						<p {...stylex.props(styles.strong)}>v{newer.revision} 已发布，与当前更改冲突</p>
						<Said content={wordsOf(newer)} fields={differences(words, wordsOf(newer))} />
						<div {...stylex.props(styles.row)}>
							<button
								type="button"
								onClick={() => {
									tell({ type: "opened", revision: newer.revision });
									open(newer);
								}}
								{...stylex.props(styles.button)}
							>
								采用 v{newer.revision}
							</button>
							<button
								type="button"
								onClick={() => {
									tell({ type: "insisted" });
									// Counted from there, so that what is published is compared with what is live.
									setDesk(newer);
									setNewer(undefined);
								}}
								{...stylex.props(styles.button)}
							>
								保留我的更改
							</button>
						</div>
					</div>
				)}
				{leaving.status === "blocked" && (
					<div role="alertdialog" aria-label="有未发布的更改" {...stylex.props(styles.row)}>
						<p {...stylex.props(styles.status)}>有未发布的更改</p>
						<button
							ref={focus}
							type="button"
							onClick={() => {
								leaving.reset();
							}}
							{...stylex.props(styles.button)}
						>
							继续编辑
						</button>
						<button
							type="button"
							onClick={() => {
								leaving.proceed();
							}}
							{...stylex.props(styles.button)}
						>
							放弃并离开
						</button>
					</div>
				)}
				<div {...stylex.props(styles.row)}>
					<p role="status" {...stylex.props(styles.status)}>
						{draft.isSending
							? "发布中"
							: problems.size > 0
								? `${problems.size} 处错误`
								: isChanged
									? `${changes.length} 处更改未发布`
									: ""}{" "}
						{outcome !== undefined && !draft.isSending && (
							<span {...stylex.props(outcome !== "published" && styles.error)}>
								{OUTCOMES[outcome]}
								{outcome === "signed-out" && (
									<a href="/admin" target="_blank" rel="noreferrer" {...stylex.props(styles.link)}>
										重新登录
									</a>
								)}
							</span>
						)}
					</p>
					<button
						type="button"
						disabled={!isChanged || draft.isSending}
						onClick={() => {
							open(desk);
							setOutcome(undefined);
						}}
						{...stylex.props(styles.button)}
					>
						放弃更改
					</button>
					<button
						type="submit"
						disabled={!isReady || problems.size > 0 || !(isChanged || !desk.isShown)}
						{...stylex.props(styles.button, styles.main)}
					>
						发布
					</button>
				</div>
			</div>
		</form>
	);
};

export const Content = () => (
	<Loaded query={useQuery(query)}>{(desk) => <Editor first={desk} />}</Loaded>
);

const NARROW = "@media (max-width: 860px)";
const MIDDLE = "@media (max-width: 1180px)";

const styles = stylex.create({
	form: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr) 360px", [MIDDLE]: "minmax(0, 1fr)" },
		alignItems: "start",
		gap: 12,
		minWidth: 0,
	},
	fields: { display: "grid", gap: 12, minWidth: 0, borderWidth: 0 },
	rail: {
		position: { default: "sticky", [MIDDLE]: "static" },
		top: 70,
		display: "grid",
		gap: 12,
		minWidth: 0,
	},
	previews: { display: "grid", gap: 20 },
	pairs: { display: "grid", gap: 14 },
	pair: {
		display: "grid",
		gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", [NARROW]: "minmax(0, 1fr)" },
		gap: "12px 16px",
	},
	field: { display: "grid", alignContent: "start", gap: 4, minWidth: 0 },
	label: { fontSize: 12, color: look.quiet },
	input: {
		width: "100%",
		minHeight: 34,
		paddingBlock: 6,
		paddingInline: 10,
		fontFamily: "inherit",
		// A phone enlarges the page for anything smaller.
		fontSize: { default: 13, "@media (pointer: coarse)": 16 },
		lineHeight: 1.6,
		color: look.text,
		outline: "none",
		backgroundColor: look.raised,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: { default: look.line, ":focus": look.accent },
		borderRadius: 7,
		opacity: { default: 1, ":disabled": 0.5 },
	},
	long: { display: "block", resize: "vertical", fieldSizing: "content", minHeight: 96 },
	wrong: { borderColor: look.poor },
	notes: { display: "grid", gap: 2, fontSize: 12 },
	error: { color: look.poor },
	advice: { color: look.fair },
	warning: { gridColumn: "1 / -1", color: look.fair },
	quiet: { fontSize: 12, color: look.quiet },
	strong: { fontWeight: 560, color: look.text },
	text: {
		fontFamily:
			'"Geist Variable", "Source Han Sans", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
		fontSize: 16,
		fontWeight: 560,
		lineHeight: { default: 1.45, ":lang(zh)": 1.65 },
		letterSpacing: { default: "-0.015em", ":lang(zh)": "0" },
		color: look.quiet,
		textWrap: "pretty",
	},
	marked: {
		color: look.text,
		textDecorationLine: "underline",
		textDecorationThickness: 1,
		textUnderlineOffset: "0.2em",
	},
	list: { display: "grid", maxHeight: 420, overflowY: "auto" },
	version: {
		display: "flex",
		justifyContent: "space-between",
		alignItems: "start",
		gap: 12,
		minHeight: 40,
		paddingBlock: 8,
		paddingInline: 16,
		borderTopWidth: 1,
		borderTopStyle: "solid",
		borderTopColor: look.line,
	},
	what: { display: "grid", gap: 4, minWidth: 0 },
	many: { paddingInline: 16, paddingBottom: 10 },
	project: { borderTopWidth: 1, borderTopStyle: "solid", borderTopColor: look.line },
	line: { display: "flex", alignItems: "center", gap: 4, paddingInlineEnd: 16 },
	open: {
		display: "flex",
		flexGrow: 1,
		alignItems: "center",
		gap: 12,
		minWidth: 0,
		paddingBlock: 8,
		paddingInlineStart: 16,
		textAlign: "start",
		backgroundColor: { default: null, ":hover": look.hover },
	},
	figure: {
		"--play": "paused",
		flexShrink: 0,
		width: 72,
		height: 45,
		overflow: "hidden",
		borderRadius: 6,
		backgroundColor: look.page,
	},
	hidden: { opacity: 0.35 },
	names: { display: "grid", minWidth: 0 },
	short: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	arrow: { display: "flex", marginInlineStart: "auto", marginInlineEnd: 8 },
	up: { transform: "rotate(180deg)" },
	about: { padding: "4px 16px 16px" },
	sign: {
		display: "grid",
		flexShrink: 0,
		placeItems: "center",
		width: 28,
		height: 28,
		borderRadius: 6,
		backgroundColor: { default: null, ":hover": look.chosen },
		opacity: { default: 1, ":disabled": 0.3 },
	},
	switch: {
		position: "relative",
		flexShrink: 0,
		appearance: "none",
		width: 30,
		height: 18,
		marginInlineStart: 8,
		borderRadius: 9,
		cursor: "pointer",
		backgroundColor: { default: "rgb(255 255 255 / 0.16)", ":checked": look.accent },
		transitionProperty: "background-color",
		transitionDuration: "120ms",
		"::before": {
			content: "''",
			position: "absolute",
			top: 2,
			left: 2,
			width: 14,
			height: 14,
			borderRadius: 7,
			backgroundColor: "#fff",
			transform: { default: null, ":checked": "translateX(12px)" },
			transitionProperty: "transform",
			transitionDuration: "120ms",
		},
	},
	row: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 },
	button: {
		display: "inline-flex",
		alignItems: "center",
		gap: 6,
		minHeight: 30,
		paddingInline: 12,
		borderRadius: 7,
		fontWeight: 500,
		color: look.text,
		backgroundColor: { default: look.chosen, ":hover": "rgb(255 255 255 / 0.12)" },
		opacity: { default: 1, ":disabled": 0.4 },
	},
	main: { backgroundColor: { default: look.accent, ":hover": "#7b86ee" } },
	link: { textDecorationLine: "underline" },
	status: { flexGrow: 1, minWidth: 0 },
	// Stays in sight, however long the page is.
	bar: {
		position: "sticky",
		zIndex: 1,
		bottom: { default: 12, [NARROW]: "calc(68px + env(safe-area-inset-bottom))" },
		gridColumn: "1 / -1",
		display: "grid",
		gap: 12,
		paddingBlock: 8,
		paddingInline: 12,
		paddingInlineStart: 16,
		borderRadius: 10,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: "rgb(255 255 255 / 0.1)",
		backgroundColor: look.raised,
		boxShadow: "0 12px 40px rgb(0 0 0 / 0.6)",
	},
	newer: { display: "grid", gap: 10 },
	said: {
		display: "grid",
		gap: 8,
		maxHeight: "40svh",
		paddingTop: 6,
		overflowY: "auto",
		overflowWrap: "anywhere",
	},
});
