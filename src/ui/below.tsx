import { Hydrate } from "@tanstack/react-start";
import { idle, visible } from "@tanstack/react-start/hydration";

import type { Contributions } from "#/domain/contributions.ts";

import { Days } from "./days.tsx";
import { Light } from "./light.tsx";
import { Writing } from "./writing.tsx";

/**
 * Everything under the first screen. The HTML is there from the start, and each part loads its code
 * one screen before it is reached. The posts do not wait for that: they only take up room while
 * their place is still ahead, so the sooner they are there, the better.
 */
export const Below = ({ history }: { readonly history: Contributions }) => (
	<>
		<Hydrate when={visible({ rootMargin: "100%" })}>
			<Days history={history} />
		</Hydrate>
		<Hydrate when={idle()}>
			<Writing />
		</Hydrate>
		<Hydrate when={visible({ rootMargin: "100%" })}>
			<Light />
		</Hydrate>
	</>
);
