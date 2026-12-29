import handler from "@tanstack/react-start/server-entry";

import { paraglideMiddleware } from "./paraglide/server.js";
import type { AdminBindings } from "./server/admin/index.ts";
import { sweep } from "./server/admin/sweep.ts";
import { makeApp, type App, type Bindings } from "./server/app.ts";
import { makeNonce, secure } from "./server/security.ts";

type Env = Bindings & AdminBindings;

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

const page = async (request: Request, env: Bindings, nonce: string): Promise<Response> => {
	const app = appFor(env);
	const [history, light] = await Promise.all([app.history(), app.light()]);
	return paraglideMiddleware(request, () =>
		handler.fetch(request, { context: { nonce, history, light } }),
	);
};

/** What only the owner may see. Its code stays out of the way of every other visit. */
const PRIVATE = /^\/api\/(?:admin|auth)\//u;
const ADMIN_PAGE = /^(?:\/zh)?\/admin(?:\/|$)/u;

const respond = async (request: Request, env: Env, nonce: string): Promise<Response> => {
	const { pathname } = new URL(request.url);
	if (PRIVATE.test(pathname)) {
		const { admin } = await import("./server/admin/index.ts");
		return admin(request, env);
	}
	if (pathname === "/api" || pathname.startsWith("/api/")) {
		return appFor(env).fetch(request);
	}
	const response = await page(request, env, nonce);
	if (!ADMIN_PAGE.test(pathname)) {
		return response;
	}
	const hidden = new Response(response.body, response);
	hidden.headers.set("x-robots-tag", "noindex");
	hidden.headers.set("cache-control", "no-store");
	return hidden;
};

export default {
	fetch: async (request, env) => {
		const nonce = makeNonce();
		return secure(await respond(request, env, nonce), nonce);
	},
	scheduled: async (_event, env) => {
		await Promise.all([appFor(env).tend(), sweep(env.DB)]);
	},
} satisfies ExportedHandler<Env>;
