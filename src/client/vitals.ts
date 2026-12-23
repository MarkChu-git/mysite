import { onCLS, onFCP, onINP, onLCP, onTTFB, type Metric } from "web-vitals";

import type { Vital } from "#/server/contract.ts";

/** Reports how fast this visit was, with nothing that says who it was. */
export const reportVitals = (page: Vital["page"]): void => {
	const send = ({ name, value, rating }: Metric) => {
		const vital = { name, value, rating, page } satisfies Vital;
		navigator.sendBeacon(
			"/api/vitals",
			new Blob([JSON.stringify(vital)], { type: "application/json" }),
		);
	};
	for (const on of [onCLS, onFCP, onINP, onLCP, onTTFB]) {
		on(send);
	}
};
