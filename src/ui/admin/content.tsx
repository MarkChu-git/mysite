/** The editor of the site's own texts, projects and links. */
import * as stylex from "@stylexjs/stylex";
import { useForm, useSelector } from "@tanstack/react-form";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useBlocker } from "@tanstack/react-router";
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
import { color } from "../tokens.stylex.ts";
import { LANGUAGE_NAMES, LINK_NAMES, sayField, sayProblem, TEXT_NAMES } from "./content-words.ts";
import { Loaded, Panel } from "./kit.tsx";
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
				{missing.length > 0 && <p {...stylex.props(styles.advice)}>字体缺字：{missing.join("")}</p>}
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

const BAD = "#ff8a80";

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
	const changesIn = (revision: number) => {
		const [before, now] = [editsAt(revision - 1), editsAt(revision)];
		if (!before || !now) {
			return [];
		}
		const content = merge(base, now);
		return differences(merge(base, before), content).map((field) => {
			const { name, value } = sayField(content, field);
			return { field, name, value };
		});
	};
	const button = (revision: number, name: string) => {
		const edits = editsAt(revision);
		return (
			edits && (
				<button
					type="button"
					aria-label={`恢复${name}`}
					disabled={isBusy}
					onClick={() => {
						onRestore(revision, merge(base, edits));
					}}
					{...stylex.props(styles.button)}
				>
					恢复
				</button>
			)
		);
	};
	return (
		<Panel title="历史">
			<ol {...stylex.props(styles.list)}>
				{history.map(({ revision, at, restores, edits }) => (
					<li key={revision} {...stylex.props(styles.version)}>
						<div {...stylex.props(styles.what)}>
							<p>
								第 {revision} 版 <span {...stylex.props(styles.quiet)}>{formatTime(at)}</span>
								{revision === latest && " 现在的"}
								{restores !== null &&
									(restores === 0 ? " 恢复成了原文" : ` 恢复自第 ${restores} 版`)}
							</p>
							{edits === null ? (
								<p {...stylex.props(styles.quiet)}>已不适用</p>
							) : (
								<details>
									<summary {...stylex.props(styles.quiet)}>改动</summary>
									<dl {...stylex.props(styles.said)}>
										{changesIn(revision).map(({ field, name, value }) => (
											<div key={field}>
												<dt {...stylex.props(styles.quiet)}>{name}</dt>
												<dd>{value}</dd>
											</div>
										))}
									</dl>
								</details>
							)}
						</div>
						{revision !== latest && button(revision, `第 ${revision} 版`)}
					</li>
				))}
				<li {...stylex.props(styles.version)}>
					<div {...stylex.props(styles.what)}>
						<p>原文{latest === 0 && " 现在的"}</p>
					</div>
					{latest !== 0 && button(0, "原文")}
				</li>
			</ol>
		</Panel>
	);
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
	published: "已发布，一分钟内生效",
	moved: "别处刚发布了新的一版，已换成那一版，没有恢复",
	"signed-out": "登录过期，改动还在，",
	outdated: "网站更新过，请先抄下改动再刷新",
	failed: "发布失败，改动还在，请再试一次",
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
					已发布的内容不再适用，访客看到的是原文，请改好重新发布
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
						{LANGUAGES.map((language) => (
							<Preview
								key={language}
								language={language}
								label={`${LANGUAGE_NAMES[language]}预览`}
								text={words.texts[language].summary}
							/>
						))}
					</Pair>
				</Panel>
				<Panel title="标题和说明">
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
				</Panel>
				<Panel title="项目">
					<form.Field name="projects" mode="array">
						{(list) => (
							<>
								<button
									type="button"
									onClick={() => {
										form.setFieldValue("projects", (all) => [newProject(), ...all]);
									}}
									{...stylex.props(styles.button, styles.add)}
								>
									加一个项目
								</button>
								{problems.has("projects") && (
									<p role="alert" {...stylex.props(styles.error)}>
										{problems.get("projects")}
									</p>
								)}
								<ol {...stylex.props(styles.projects)}>
									{list.state.value.map(({ id, name }, index) => {
										const isOwn = !desk.base.projects.some((project) => project.id === id);
										const called = name.trim() || "新项目";
										return (
											<li key={id} aria-label={called} {...stylex.props(styles.project)}>
												<div {...stylex.props(styles.figure)}>
													<Figure id={id} />
												</div>
												<div {...stylex.props(styles.about)}>
													<Pair>
														<form.Field name={`projects[${index}].name`}>
															{(field) => (
																<TextField
																	label="名字"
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
																	label="地址"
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
																		label={`一句话介绍（${LANGUAGE_NAMES[language]}）`}
																		language={language}
																		value={field.state.value}
																		onChange={field.handleChange}
																		error={problems.get(field.name)}
																	/>
																)}
															</form.Field>
														))}
													</Pair>
													<div {...stylex.props(styles.row)}>
														<form.Field name={`projects[${index}].isShown`}>
															{(field) => (
																<label {...stylex.props(styles.check)}>
																	<input
																		type="checkbox"
																		checked={field.state.value}
																		onChange={({ target }) => {
																			field.handleChange(target.checked);
																		}}
																	/>
																	显示
																</label>
															)}
														</form.Field>
														<button
															type="button"
															aria-label={`把 ${called} 往前移`}
															disabled={index === 0}
															onClick={() => {
																list.swapValues(index, index - 1);
															}}
															{...stylex.props(styles.button)}
														>
															往前移
														</button>
														<button
															type="button"
															aria-label={`把 ${called} 往后移`}
															disabled={index === list.state.value.length - 1}
															onClick={() => {
																list.swapValues(index, index + 1);
															}}
															{...stylex.props(styles.button)}
														>
															往后移
														</button>
														{isOwn && (
															<button
																type="button"
																aria-label={`删掉 ${called}`}
																onClick={() => {
																	list.removeValue(index);
																}}
																{...stylex.props(styles.button)}
															>
																删掉
															</button>
														)}
													</div>
												</div>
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
			<History
				desk={desk}
				isBusy={isChanged || !isReady}
				onRestore={(restores, wanted) => {
					send.mutate({ words: wanted, restores });
				}}
			/>
			<div {...stylex.props(styles.bar)}>
				{newer && draft.newer !== undefined && (
					<div role="alert" {...stylex.props(styles.newer)}>
						<p>别处刚发布了第 {newer.revision} 版，不同的地方是</p>
						<dl {...stylex.props(styles.said)}>
							{differences(words, wordsOf(newer)).map((field) => {
								const { name, value } = sayField(wordsOf(newer), field);
								return (
									<div key={field}>
										<dt {...stylex.props(styles.quiet)}>{name}</dt>
										<dd>{value}</dd>
									</div>
								);
							})}
						</dl>
						<div {...stylex.props(styles.row)}>
							<button
								type="button"
								onClick={() => {
									tell({ type: "opened", revision: newer.revision });
									open(newer);
								}}
								{...stylex.props(styles.button)}
							>
								用那一版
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
								用我的
							</button>
						</div>
					</div>
				)}
				{leaving.status === "blocked" && (
					<div role="alertdialog" aria-label="还有改动没发布" {...stylex.props(styles.row)}>
						<p>还有改动没发布</p>
						<button
							type="button"
							onClick={() => {
								leaving.reset();
							}}
							{...stylex.props(styles.button)}
						>
							留下
						</button>
						<button
							type="button"
							onClick={() => {
								leaving.proceed();
							}}
							{...stylex.props(styles.button)}
						>
							离开
						</button>
					</div>
				)}
				<div {...stylex.props(styles.row)}>
					<p role="status" {...stylex.props(styles.status)}>
						{draft.isSending
							? "正在发布"
							: problems.size > 0
								? `有 ${problems.size} 处要改`
								: isChanged
									? `${changes.length} 处改动没发布`
									: ""}{" "}
						{outcome !== undefined && !draft.isSending && (
							<span {...stylex.props(outcome !== "published" && styles.error)}>
								{OUTCOMES[outcome]}
								{outcome === "signed-out" && (
									<a href="/admin" target="_blank" rel="noreferrer" {...stylex.props(styles.link)}>
										去新标签页登录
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
						放弃改动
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

const NARROW = "@media (max-width: 760px)";

const styles = stylex.create({
	pair: {
		display: "grid",
		gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", [NARROW]: "minmax(0, 1fr)" },
		gap: "0.75rem 1rem",
	},
	field: { display: "grid", alignContent: "start", gap: "0.25rem", minWidth: 0 },
	label: { fontSize: "0.8125rem", color: color.quiet },
	input: {
		width: "100%",
		minHeight: "2.5rem",
		padding: "0.5rem 0.75rem",
		fontFamily: "inherit",
		// A phone enlarges the page for anything smaller.
		fontSize: "1rem",
		lineHeight: 1.5,
		color: color.text,
		backgroundColor: color.page,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: 9,
		opacity: { default: 1, ":disabled": 0.5 },
	},
	long: { display: "block", resize: "vertical", fieldSizing: "content", minHeight: "6rem" },
	wrong: { borderColor: BAD },
	notes: { display: "grid", gap: "0.125rem", fontSize: "0.8125rem", lineHeight: 1.5 },
	error: { color: BAD },
	advice: { color: "#ffc37a" },
	text: {
		fontFamily:
			'"Geist Variable", "Source Han Sans", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
		fontSize: "1.25rem",
		fontWeight: 560,
		lineHeight: { default: 1.4, ":lang(zh)": 1.6 },
		letterSpacing: { default: "-0.02em", ":lang(zh)": "0" },
		color: color.quiet,
		textWrap: "pretty",
	},
	marked: {
		color: color.text,
		textDecorationLine: "underline",
		textDecorationThickness: 1,
		textUnderlineOffset: "0.2em",
	},
	list: { display: "grid", gap: "0.75rem", fontSize: "0.875rem" },
	version: {
		display: "flex",
		justifyContent: "space-between",
		alignItems: "start",
		gap: "1rem",
		paddingBlockStart: "0.75rem",
		borderTopWidth: 1,
		borderTopStyle: "solid",
		borderTopColor: color.faint,
	},
	what: { display: "grid", gap: "0.25rem", minWidth: 0 },
	form: { display: "grid", gap: "1rem", minWidth: 0 },
	fields: { display: "grid", gap: "1rem", minWidth: 0, borderWidth: 0 },
	warning: { color: "#ffc37a" },
	quiet: { color: color.quiet },
	projects: { display: "grid", gap: "1.5rem" },
	project: {
		display: "grid",
		gridTemplateColumns: { default: "10rem minmax(0, 1fr)", [NARROW]: "minmax(0, 1fr)" },
		gap: "0.75rem 1.25rem",
		paddingBlockStart: "1rem",
		borderTopWidth: 1,
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
	figure: { "--play": "running", height: "6.25rem" },
	about: { display: "grid", gap: "0.75rem", minWidth: 0 },
	row: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.5rem 0.75rem" },
	check: { display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.875rem" },
	button: {
		minHeight: "2.25rem",
		paddingInline: "0.875rem",
		borderRadius: 9,
		fontSize: "0.875rem",
		backgroundColor: color.line,
		opacity: { default: 1, ":disabled": 0.4 },
	},
	add: { justifySelf: "start" },
	main: { fontWeight: 620, color: color.page, backgroundColor: color.text },
	link: { textDecorationLine: "underline" },
	status: { flexGrow: 1, minWidth: 0, fontSize: "0.875rem" },
	// Stays in sight, however long the page is.
	bar: {
		position: "sticky",
		bottom: "0.75rem",
		display: "grid",
		gap: "0.75rem",
		padding: "0.75rem 1rem",
		borderRadius: 14,
		backgroundColor: "#1d1d1b",
		boxShadow: "0 12px 40px rgb(0 0 0 / 0.6)",
	},
	newer: { display: "grid", gap: "0.75rem", fontSize: "0.875rem" },
	said: { display: "grid", gap: "0.5rem", maxHeight: "40svh", overflowY: "auto" },
});
