import { makeApp, type App, type Bindings } from "./server/app.ts";
import { makeNonce, secure } from "./server/security.ts";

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

export default {
	fetch: async (request, env) => secure(await appFor(env).fetch(request), makeNonce()),
	scheduled: (_event, env) => appFor(env).tend(),
} satisfies ExportedHandler<Bindings>;
