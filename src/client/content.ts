/** The texts and links of the page: those in this repository, with what the owner changed over them. */
import { useRouter } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getStartContext } from "@tanstack/start-storage-context";

import { LINKS } from "#/content/site.ts";
import { fill, type Edits, type Links, type TextKey, type Values } from "#/domain/content.ts";
import { getLocale } from "#/paraglide/runtime.js";

/** The server has the changes at hand. The browser gets them with the page, and never asks again. */
export const loadContent = createIsomorphicFn()
	.server(
		(): Edits =>
			(getStartContext().contextAfterGlobalMiddlewares as { readonly content: Edits }).content,
	)
	.client((): Edits => ({}));

/** Says a text of the page in its language. Without a change it is the message as it always was. */
export const textOf = <V extends Values>(
	edits: Edits,
	key: TextKey,
	message: (values: V) => string,
	values: V,
): string => {
	const changed = edits.texts?.[getLocale()]?.[key];
	return changed === undefined ? message(values) : fill(changed, values);
};

export const linksOf = ({ links }: Edits): Links => ({ ...LINKS, ...links });

export const useContent = (): Edits => useRouter().options.context.content;
export const useLinks = (): Links => linksOf(useContent());
