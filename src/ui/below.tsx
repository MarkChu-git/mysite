import { Hydrate } from "@tanstack/react-start";
import { visible } from "@tanstack/react-start/hydration";

import { Light } from "./light.tsx";
import { Writing } from "./writing.tsx";
import { Year } from "./year.tsx";

/**
 * Everything under the first screen. The HTML is there from the start, and each part loads its code
 * one screen before it is reached.
 */
export const Below = () => (
	<>
		<Hydrate when={visible({ rootMargin: "100%" })}>
			<Year />
		</Hydrate>
		<Hydrate when={visible({ rootMargin: "100%" })}>
			<Writing />
		</Hydrate>
		<Hydrate when={visible({ rootMargin: "100%" })}>
			<Light />
		</Hydrate>
	</>
);
