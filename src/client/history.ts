import { createIsomorphicFn } from "@tanstack/react-start";
import { getStartContext } from "@tanstack/start-storage-context";

import type { Colour } from "#/domain/colours.ts";
import type { Edits } from "#/domain/content.ts";
import type { Contributions } from "#/domain/contributions.ts";

/** The days to show. The server has them at hand, and puts them into the page. */
export const loadHistory = createIsomorphicFn()
	.server((): Contributions | Promise<Contributions> => {
		const { history } = getStartContext().contextAfterGlobalMiddlewares as {
			readonly history: Contributions;
		};
		return history;
	})
	.client(async (): Promise<Contributions> => {
		const answer = await fetch("/api/history");
		return answer.json();
	});

declare module "@tanstack/react-start" {
	interface Register {
		server: {
			requestContext: {
				readonly history: Contributions;
				readonly light: Colour;
				readonly content: Edits;
			};
		};
	}
}
