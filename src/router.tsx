import { createRouter } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getStartContext } from "@tanstack/start-storage-context";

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
