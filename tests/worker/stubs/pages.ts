/** Stands in for the rendered pages, which the browser tests cover. */
const pages = {
	fetch: (_request: Request, { context }: { context: { nonce: string } }) =>
		new Response(`<script nonce="${context.nonce}"></script>`, {
			headers: { "content-type": "text/html" },
		}),
};

export default pages;
