/**
 * What the owner can change without a deployment, and how a change is laid over the texts in this
 * repository. Only what was changed is ever written down, so everything else still follows the
 * repository. The rules that a change has to keep are in `content-rules.ts`, which no visitor
 * needs.
 */

export const LANGUAGES = ["en", "zh"] as const;
export type Language = (typeof LANGUAGES)[number];

/** The same words in both languages. */
export type Both = Readonly<Record<Language, string>>;

/** The texts that can be changed. The names are those in `messages/`. */
export type TextKey =
	| "page_title"
	| "page_description"
	| "summary"
	| "mark_note"
	| "projects_title"
	| "grains_title"
	| "grains_detail"
	| "grains_source"
	| "light_title"
	| "contact_title";
export type Texts = Readonly<Record<TextKey, string>>;

export interface Links {
	readonly blog: string;
	readonly github: string;
	readonly linkedin: string;
	readonly email: string;
}

export interface Project {
	/** Never changes. A project of this repository has a drawing under this name. */
	readonly id: string;
	readonly name: string;
	readonly href: string;
	readonly about: Both;
	readonly isShown: boolean;
}

/** Everything that can be changed, in full. */
export interface Content {
	readonly texts: Readonly<Record<Language, Texts>>;
	readonly links: Links;
	readonly projects: readonly Project[];
}

export interface ProjectEdit extends Partial<Omit<Project, "id" | "about">> {
	readonly id: string;
	readonly about?: Partial<Both>;
}

/** What differs from the repository. Nothing at all is `{}`. */
export interface Edits {
	readonly texts?: Readonly<Partial<Record<Language, Partial<Texts>>>>;
	readonly links?: Partial<Links>;
	readonly projects?: readonly ProjectEdit[];
	/** Projects that are not in the repository. */
	readonly added?: readonly Project[];
	/** Only when the projects were put in another order. */
	readonly order?: readonly string[];
}

/** One published version, as the editor gets it. */
export interface Revision {
	readonly revision: number;
	readonly at: string;
	/** The older revision that was brought back, if this is one. */
	readonly restores: number | null;
	/** Nothing when the site can no longer read it. */
	readonly edits: Edits | null;
}

/** Everything that the editor needs. */
export interface Desk {
	/** The latest revision. Before the first one it is 0, which is the repository itself. */
	readonly revision: number;
	readonly edits: Edits;
	/** Whether visitors see it. If it no longer fits the site, they see the repository's texts. */
	readonly isShown: boolean;
	readonly base: Content;
	/** The latest first. */
	readonly history: readonly Revision[];
}

/** Lays the changes over the projects of the repository. */
export const arrange = (base: readonly Project[], edits: Edits): readonly Project[] => {
	const own = base.map((project): Project => {
		const edit = edits.projects?.find(({ id }) => id === project.id);
		return edit ? { ...project, ...edit, about: { ...project.about, ...edit.about } } : project;
	});
	// The latest come first. That is also where a project goes that the owner has not placed yet.
	const all = [...(edits.added ?? []), ...own];
	const placeOf = ({ id }: Project) => edits.order?.indexOf(id) ?? -1;
	return all.toSorted((one, other) => placeOf(one) - placeOf(other));
};

/** A piece of a text, in the form in which Paraglide gives its own to the page. */
export type Part =
	| { readonly type: "text"; readonly value: string }
	| {
			readonly type: "markup-start" | "markup-end";
			readonly name: string;
			readonly options: Record<string, never>;
			readonly attributes: Record<string, never>;
	  };

/** Splits a text at its marks, such as `{#days}` and `{/days}`. */
export const partsOf = (text: string): readonly Part[] =>
	text
		.split(/(\{[#/]\w+\})/u)
		.filter((piece) => piece !== "")
		.map((piece): Part => {
			const mark = /^\{([#/])(\w+)\}$/u.exec(piece);
			return mark
				? {
						type: mark[1] === "#" ? "markup-start" : "markup-end",
						name: mark[2] ?? "",
						options: {},
						attributes: {},
					}
				: { type: "text", value: piece };
		});

export type Values = Readonly<Record<string, string | number>>;

/** Puts values where a text has their names, such as `{count}`. */
export const fill = (text: string, values: Values): string =>
	text.replaceAll(/\{(\w+)\}/gu, (all, name: string) =>
		Object.hasOwn(values, name) ? String(values[name]) : all,
	);
