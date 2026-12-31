import handler from "@tanstack/react-start/server-entry";

import { defineCustomServerStrategy } from "./paraglide/runtime.js";
import { paraglideMiddleware } from "./paraglide/server.js";
import { makeApp, type App, type Bindings } from "./server/app.ts";
import { makeNonce, secure } from "./server/security.ts";

/** A link on this site that leads to the English page means it, also without scripts. */
defineCustomServerStrategy("custom-link", {
	getLocale: (request) =>
		request?.headers.get("sec-fetch-site") === "same-origin" ? "en" : undefined,
});

/** One application per set of bindings, which in production means one per isolate. */
const apps = new WeakMap<D1Database, App>();

const appFor = (env: Bindings): App => {
	const existing = apps.get(env.DB);
	if (existing) {
		return existing;
	}
	const app = makeApp(env);
	apps.set(env.DB, app);
	return app;
};

const page = (request: Request, env: Bindings, nonce: string): Promise<Response> =>
	paraglideMiddleware(
		request,
		async () => {
			const app = appFor(env);
			const [history, light] = await Promise.all([app.history(), app.light()]);
			return handler.fetch(request, { context: { nonce, history, light } });
		},
		{ redirect: "navigation" },
	);

export default {
	fetch: async (request, env) => {
		const nonce = makeNonce();
		const { pathname } = new URL(request.url);
		const isApi = pathname === "/api" || pathname.startsWith("/api/");
		const response = secure(
			await (isApi ? appFor(env).fetch(request) : page(request, env, nonce)),
			nonce,
		);
		if (pathname === "/") {
			// Paraglide names what its own rules read. It cannot know what `custom-link` reads.
			response.headers.append("vary", "Sec-Fetch-Site");
		}
		return response;
	},
	scheduled: (_event, env) => appFor(env).tend(),
} satisfies ExportedHandler<Bindings>;
