import { Context, Effect, Layer } from "effect";

/** Cloudflare's rate limiting, seen as a service so that tests can stand in for it. */
export class Limiter extends Context.Service<
	Limiter,
	{ readonly allows: (key: string) => Effect.Effect<boolean> }
>()("mysite/Limiter") {
	static readonly fromBinding = (binding: RateLimit): Layer.Layer<Limiter> =>
		Layer.succeed(Limiter, {
			allows: (key) =>
				Effect.tryPromise(async () => binding.limit({ key })).pipe(
					Effect.map(({ success }) => success),
					// A broken limiter must not close the site.
					Effect.tapError((error) => Effect.logError("The rate limiter failed", error)),
					Effect.orElseSucceed(() => true),
				),
		});
}
