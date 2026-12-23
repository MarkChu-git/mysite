import { createIsomorphicFn } from "@tanstack/react-start";
import { getStartContext } from "@tanstack/start-storage-context";

import type { Colour } from "#/domain/colours.ts";

/** The light that the picture of the site is in when somebody shares it. Only the server draws it. */
export const loadLight = createIsomorphicFn()
	.server(
		(): Colour =>
			(getStartContext().contextAfterGlobalMiddlewares as { readonly light: Colour }).light,
	)
	.client((): Colour => "orange");
