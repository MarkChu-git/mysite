/**
 * The contract of the public API.
 *
 * The server, the browser client and `openapi.json` all come from this file. It holds no server
 * code, so the browser can import it.
 */
import { Schema } from "effect";
import {
	HttpApi,
	HttpApiEndpoint,
	HttpApiError,
	HttpApiGroup,
	HttpApiMiddleware,
	HttpApiSchema,
	OpenApi,
} from "effect/http-api";

import { NM_MAX, NM_MIN } from "#/domain/spectrum.ts";

const Wavelength = Schema.Int.check(
	Schema.isBetween({ minimum: NM_MIN, maximum: NM_MAX }),
).annotate({
	identifier: "Wavelength",
	description: "A wavelength of visible light, in nanometres",
});

const Count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));

export const Spectrum = Schema.Struct({
	total: Count,
	counts: Schema.Array(Schema.Struct({ nm: Wavelength, count: Count })),
}).annotate({ identifier: "Spectrum" });
export type Spectrum = typeof Spectrum.Type;

export const Post = Schema.Struct({
	title: Schema.NonEmptyString,
	href: Schema.String.check(Schema.isPattern(/^https:\/\/blog\.markos\.cat\//u)),
	/** ISO date. */
	date: Schema.String.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/u)),
}).annotate({ identifier: "Post" });
export type Post = typeof Post.Type;

/** Every day from the first one with something on it. */
export const History = Schema.Struct({
	from: Schema.String.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/u)),
	total: Count,
	days: Schema.Array(Count).check(Schema.isMinLength(1)),
}).annotate({ identifier: "History" });

const VITALS = ["CLS", "FCP", "INP", "LCP", "TTFB"] as const;

const PAGE = Schema.Literals(["/", "/zh"]);
const MEASURED = {
	name: Schema.Literals(VITALS),
	value: Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 600_000 })),
	rating: Schema.Literals(["good", "needs-improvement", "poor"]),
};

const Vital = Schema.Struct({ ...MEASURED, page: PAGE }).annotate({ identifier: "Vital" });

/** How fast one visit was. */
export const Visit = Schema.Struct({
	page: PAGE,
	vitals: Schema.Array(Schema.Struct(MEASURED)).check(
		Schema.isMinLength(1),
		Schema.isMaxLength(VITALS.length),
	),
}).annotate({ identifier: "Visit" });
export type Visit = typeof Visit.Type;

export class TooManyRequests extends HttpApiError.Problem<TooManyRequests>()("TooManyRequests", {
	type: "about:blank",
	status: 429,
	title: "Too many requests",
}) {}

export class Unavailable extends HttpApiError.Problem<Unavailable>()("Unavailable", {
	type: "about:blank",
	status: 503,
	title: "Temporarily unavailable",
}) {}

const spectrum = HttpApiGroup.make("spectrum")
	.add(
		HttpApiEndpoint.get("read", "/spectrum", { success: Spectrum, error: Unavailable }).annotate(
			OpenApi.Summary,
			"The light left by all visitors",
		),
		HttpApiEndpoint.put("leave", "/spectrum/mine", {
			payload: Schema.Struct({ nm: Wavelength }),
			success: Spectrum,
			error: [TooManyRequests, Unavailable],
		}).annotate(OpenApi.Summary, "Leave a wavelength, or change the one left today"),
	)
	.annotate(OpenApi.Description, "One wavelength per visitor per day. No personal data is kept.");

const writing = HttpApiGroup.make("writing").add(
	HttpApiEndpoint.get("latest", "/writing", {
		success: Schema.Struct({ posts: Schema.Array(Post) }),
		error: Unavailable,
	}).annotate(OpenApi.Summary, "The latest posts from the blog"),
);

const history = HttpApiGroup.make("history").add(
	HttpApiEndpoint.get("read", "/history", { success: History }).annotate(
		OpenApi.Summary,
		"How much was made on each day",
	),
);

const system = HttpApiGroup.make("system").add(
	HttpApiEndpoint.get("health", "/health", {
		success: Schema.Struct({ status: Schema.Literal("ok") }),
		error: Unavailable,
	}).annotate(OpenApi.Summary, "Whether the site and its database work"),
	HttpApiEndpoint.post("visit", "/visits", {
		payload: Visit,
		success: HttpApiSchema.NoContent,
		error: TooManyRequests,
	}).annotate(OpenApi.Summary, "Report how fast the page was for a visitor"),
	// For pages that were open before there was `/visits`. Nothing new uses it.
	HttpApiEndpoint.post("vitals", "/vitals", {
		payload: Vital,
		success: HttpApiSchema.NoContent,
		error: TooManyRequests,
	}).annotate(OpenApi.Summary, "Report one number of how fast the page was"),
);

export class Api extends HttpApi.make("mysite")
	.add(spectrum, writing, history, system)
	.middleware(HttpApiMiddleware.ProblemDetails)
	.prefix("/api")
	// The contract says that nothing else may be sent, so nothing else is taken.
	.annotate(HttpApi.PayloadParseOptions, { onExcessProperty: "error" })
	.annotateMerge(
		OpenApi.annotations({
			title: "Mark Chu",
			version: "1.0.0",
			description: "The public API behind Mark Chu's homepage.",
		}),
	) {}
