// Read as text, so that the test starts from the same tables as production.
import schema from "../../migrations/0001_spectrum.sql" with { type: "text" };
/** The API as deployed, without the pages. Tear runs it against its own D1 and its own clock. */
import { makeApp, type App, type Bindings } from "../../src/server/app.ts";

/**
 * Lets database calls through one at a time, in an order that the seed decides. Tear's own D1
 * answers so fast that a request would otherwise finish before the next one starts.
 */
const shuffled = (db: D1Database): D1Database => {
	const waiting: ((value: boolean) => void)[] = [];
	const turn = async (): Promise<void> => {
		const { promise, resolve } = Promise.withResolvers<boolean>();
		waiting.push(resolve);
		setTimeout(() => {
			const [next] = waiting.splice(Math.floor(Math.random() * waiting.length), 1);
			next?.(true);
		}, 0);
		await promise;
	};
	const slow = <T extends object>(target: T, names: readonly string[]): T =>
		new Proxy(target, {
			get: (object, name) => {
				const value: unknown = Reflect.get(object, name);
				if (typeof value !== "function") {
					return value;
				}
				return (...args: readonly unknown[]): unknown => {
					const call = (): unknown => Reflect.apply(value, object, args);
					if (names.includes(String(name))) {
						return turn().then(call);
					}
					const made = call();
					// `prepare` and `bind` give statements, which also have to wait for their turn.
					return typeof made === "object" && made !== null && !(made instanceof Promise)
						? slow(made, ["all", "run", "raw", "first"])
						: made;
				};
			},
		});
	return slow(db, ["batch", "exec"]);
};

const LIMITER: RateLimit = { limit: () => Promise.resolve({ success: true }) };

let app: App | undefined;
const appFor = (env: Bindings): App => {
	app ??= makeApp({ DB: shuffled(env.DB), LIMITER });
	return app;
};

const statements = schema
	.replaceAll(/--.*$/gmu, "")
	.split(";")
	.filter((sql) => sql.trim() !== "");

const worker = {
	fetch: async (request: Request, env: Bindings): Promise<Response> => {
		const { pathname } = new URL(request.url);
		if (pathname === "/setup") {
			await env.DB.batch(statements.map((sql) => env.DB.prepare(sql)));
			return new Response("ready");
		}
		if (pathname === "/together") {
			// Several requests at once. Tear decides which statement runs first, second and so on.
			const { from, nms } = await request.json<{ from: string; nms: readonly number[] }>();
			const responses = await Promise.all(
				nms.map((nm) =>
					appFor(env).fetch(
						new Request(new URL("/api/spectrum/mine", request.url), {
							method: "PUT",
							headers: { "content-type": "application/json", "cf-connecting-ip": from },
							body: JSON.stringify({ nm }),
						}),
					),
				),
			);
			return Response.json(responses.map(({ status }) => status));
		}
		return appFor(env).fetch(request);
	},
	scheduled: (_event: unknown, env: Bindings): Promise<void> => appFor(env).forget(),
};

export default worker;
