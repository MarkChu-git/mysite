import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";
export const Route = createFileRoute("/api/ping")({ server: { handlers: { GET: () => Effect.runPromise(Effect.succeed(Response.json({ ok: true, ua: navigator.userAgent }))) } } });
