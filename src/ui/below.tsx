import { Hydrate } from "@tanstack/react-start";
import { visible } from "@tanstack/react-start/hydration";

import type { Contributions } from "#/domain/contributions.ts";

import { Days } from "./days.tsx";
import { Light } from "./light.tsx";

/**
 * Everything under the first screen. The HTML is there from the start, and each part loads its code
 * one screen before it is reached.
 */
export const Below = ({ history }: { readonly history: Contributions }) => (
	<>
		<Hydrate when={visible({ rootMargin: "100%" })}>
			<Days history={history} />
		</Hydrate>
		<Hydrate when={visible({ rootMargin: "100%" })}>
			<Light />
		</Hydrate>
	</>
);
