import { createRouter } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getStartContext } from "@tanstack/start-storage-context";

import {
	baseLocale,
	deLocalizeUrl,
	extractLocaleFromUrl,
	isServer,
	localizeUrl,
	overwriteGetLocale,
} from "#/paraglide/runtime.js";

import { routeTree } from "./routeTree.gen.ts";
import { Broken } from "./ui/broken.tsx";

// The server has settled the language by the time a page is open. From then on only the address
// counts, so that a choice made in another tab cannot mix two languages on this one.
if (!isServer) {
	overwriteGetLocale(() => extractLocaleFromUrl(globalThis.location.href) ?? baseLocale);
}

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
	return createRouter({
		routeTree,
		scrollRestoration: true,
		defaultErrorComponent: Broken,
		...(nonce !== undefined && { ssr: { nonce } }),
		rewrite: {
			input: ({ url }) => deLocalizeUrl(url),
			output: ({ url }) => localizeUrl(url),
		},
	});
};

declare module "@tanstack/react-router" {
	interface Register {
		router: ReturnType<typeof getRouter>;
	}
}
