import { Hydrate } from "@tanstack/react-start";
import { idle, visible } from "@tanstack/react-start/hydration";

import type { Contributions } from "#/domain/contributions.ts";

import { Days } from "./days.tsx";
import { Light } from "./light.tsx";

/**
 * Everything under the first screen. The HTML is there from the start. The code comes once the
 * first screen is done, and runs one screen before it is reached, so that a quick finger finds it
 * ready.
 */
export const Below = ({ history }: { readonly history: Contributions }) => (
	<>
		<Hydrate when={visible({ rootMargin: "100%" })} prefetch={idle()}>
			<Days history={history} />
		</Hydrate>
		<Hydrate when={visible({ rootMargin: "100%" })} prefetch={idle()}>
			<Light />
		</Hydrate>
	</>
);
