/**
 * Cloudflare compresses text before it leaves the edge, and the local preview does not. This does
 * that one thing, so that Lighthouse measures what visitors download.
 */
import { serve } from "bun";

const UPSTREAM = process.env["UPSTREAM"] ?? "http://localhost:5200";
const TEXT = /^(?:text\/|application\/(?:javascript|json|xml|rss\+xml)|image\/svg)/u;

serve({
	port: 5201,
	fetch: async (request) => {
		const { pathname, search } = new URL(request.url);
		const response = await fetch(`${UPSTREAM}${pathname}${search}`, {
			method: request.method,
			headers: request.headers,
			body: request.body,
			redirect: "manual",
		});
		const headers = new Headers(response.headers);
		if (response.body === null || !TEXT.test(headers.get("content-type") ?? "")) {
			return new Response(response.body, { status: response.status, headers });
		}
		headers.delete("content-length");
		headers.set("content-encoding", "gzip");
		return new Response(response.body.pipeThrough(new CompressionStream("gzip")), {
			status: response.status,
			headers,
		});
	},
});
console.log("The edge is up");
