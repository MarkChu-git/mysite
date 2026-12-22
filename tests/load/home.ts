/** A small storm on the page and the API. It finds what slows down when many ask at once. */
import { check } from "k6";
import http from "k6/http";
import type { Options } from "k6/options";

const SITE = __ENV["SITE"] ?? "http://localhost:5200";

export const options: Options = {
	vus: 10,
	duration: "20s",
	thresholds: {
		checks: ["rate==1"],
		http_req_failed: ["rate==0"],
		// Ten times what one visitor waits for on a slow test machine.
		"http_req_duration{kind:page}": ["p(95)<1500"],
		"http_req_duration{kind:api}": ["p(95)<800"],
	},
};

export default function visit(): void {
	const page = http.get(`${SITE}/?p=grep.ai-sort.name-head.3`, { tags: { kind: "page" } });
	check(page, {
		"the page answers": ({ status }) => status === 200,
		"with its content": ({ body }) => typeof body === "string" && body.includes("Mark Chu"),
	});
	const spectrum = http.get(`${SITE}/api/spectrum`, { tags: { kind: "api" } });
	check(spectrum, { "the API answers": ({ status }) => status === 200 });
}
