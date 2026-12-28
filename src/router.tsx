import { createRouter } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getStartContext } from "@tanstack/start-storage-context";

import { loadContent } from "#/client/content.ts";
import type { Edits } from "#/domain/content.ts";
import { deLocalizeUrl, localizeUrl } from "#/paraglide/runtime.js";

import { routeTree } from "./routeTree.gen.ts";
import { Broken } from "./ui/broken.tsx";

const getNonce = createIsomorphicFn()
	.server((): string | undefined => {
		const context: unknown = getStartContext().contextAfterGlobalMiddlewares;
		return typeof context === "object" && context !== null && "nonce" in context
			? String(context.nonce)
			: undefined;
	})
	.client((): string | undefined => undefined);

export const getRouter = () => {
	const nonce = getNonce();
	const content = loadContent();
	const router = createRouter({
		routeTree,
		context: { content },
		// The browser has to begin with the texts that the server wrote, or they would change in front of
		// the visitor. They stay for the whole visit, in both languages.
		dehydrate: () => ({ content }),
		hydrate: ({ content: arrived }: { readonly content: Edits }) => {
			router.update({ ...router.options, context: { content: arrived } });
		},
		scrollRestoration: true,
		defaultErrorComponent: Broken,
		...(nonce !== undefined && { ssr: { nonce } }),
		rewrite: {
			input: ({ url }) => deLocalizeUrl(url),
			output: ({ url }) => localizeUrl(url),
		},
	});
	return router;
};

declare module "@tanstack/react-router" {
	interface Register {
		router: ReturnType<typeof getRouter>;
	}
}
