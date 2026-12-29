/** Stands in for the rendered pages, which the browser tests cover. */
const pages = {
	fetch: (
		_request: Request,
		{ context }: { context: { nonce: string; light: string; history: { total: number } } },
	) =>
		new Response(
			`<script nonce="${context.nonce}"></script>${context.light} ${context.history.total} things`,
			{
				headers: { "content-type": "text/html" },
			},
		),
};

export default pages;
