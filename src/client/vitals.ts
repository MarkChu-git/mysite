import { onCLS, onFCP, onINP, onLCP, onTTFB, type Metric } from "web-vitals";

import type { Visit } from "#/server/contract.ts";

/**
 * Reports how fast this visit was, with nothing that says who it was. It is all sent at once when
 * the page is left: one request for each number would soon be too many from people who share an
 * address, as in a school.
 */
export const reportVitals = (page: Visit["page"]): void => {
	const vitals = new Map<Metric["name"], Visit["vitals"][number]>();
	for (const on of [onCLS, onFCP, onINP, onLCP, onTTFB]) {
		on(({ name, value, rating }: Metric) => {
			vitals.set(name, { name, value, rating });
		});
	}
	// After the listeners of web-vitals, which settle the last numbers at the same moment.
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState !== "hidden" || vitals.size === 0) {
			return;
		}
		const visit = { page, vitals: [...vitals.values()] } satisfies Visit;
		vitals.clear();
		navigator.sendBeacon(
			"/api/visits",
			new Blob([JSON.stringify(visit)], { type: "application/json" }),
		);
	});
};
