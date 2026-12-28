/** Stands in for the rendered pages, which the browser tests cover. */
interface Context {
	readonly nonce: string;
	readonly light: string;
	readonly history: { readonly total: number };
	readonly content: object;
}

const pages = {
	fetch: (_request: Request, { context }: { context: Context }) =>
		new Response(
			`<script nonce="${context.nonce}"></script>${context.light} ${context.history.total} things`,
			{
				headers: { "content-type": "text/html", "x-content": JSON.stringify(context.content) },
			},
		),
};

export default pages;
