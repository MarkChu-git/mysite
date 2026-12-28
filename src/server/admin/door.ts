/** Finds out what the door in `gate.ts` wants to know about a request. It decides nothing itself. */
import { Effect } from "effect";

import { SITE_URL } from "#/content/site.ts";
import { answerTo, isHome, placeOf, type Knock, type Refusal } from "#/domain/gate.ts";

import { Limiter } from "../limiter.ts";
import { sessionOf, type Auth } from "./auth.ts";

/** Signing in needs a few hundred bytes. */
const MOST_BYTES = 4096;

/** The door's last word, with what is needed to act on it. */
export type Decision =
	| { readonly type: "refuse"; readonly status: Refusal }
	| { readonly type: "handOver"; readonly auth: Auth; readonly request: Request }
	| { readonly type: "read" }
	| { readonly type: "write" };

/**
 * The same request with its body in memory, or nothing when the body is too long. The bytes are
 * counted, because a sender can say anything about their number, and the rest is never read.
 */
const smallOf = async (request: Request): Promise<Request | undefined> => {
	if (request.body === null) {
		return request;
	}
	const parts: Uint8Array<ArrayBuffer>[] = [];
	let length = 0;
	for await (const part of request.body as ReadableStream<Uint8Array<ArrayBuffer>>) {
		length += part.byteLength;
		if (length > MOST_BYTES) {
			return undefined;
		}
		parts.push(part);
	}
	return new Request(request.url, {
		method: request.method,
		headers: request.headers,
		body: await new Blob(parts).arrayBuffer(),
	});
};

const isWithinLimit = (headers: Headers, binding: RateLimit): Promise<boolean> =>
	Effect.gen(function* () {
		const limiter = yield* Limiter;
		return yield* limiter.allows(`auth:${headers.get("cf-connecting-ip") ?? "unknown"}`);
	}).pipe(Effect.provide(Limiter.fromBinding(binding)), Effect.runPromise);

const isJson = (headers: Headers): boolean =>
	headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() === "application/json";

export const ask = (
	request: Request,
	env: { readonly DB: D1Database; readonly LIMITER: RateLimit },
	auth: Auth | undefined,
): Promise<Decision> => {
	const { origin: site, pathname } = new URL(request.url);
	const { headers, method } = request;

	/** Answers the questions of the door until it has none. A body can be read once, so it is kept. */
	const decide = async (knock: Knock, kept: Request): Promise<Decision> => {
		const answer = answerTo(knock);
		if (answer.type === "refuse") {
			return answer;
		}
		// The door has refused already when this is missing, but the compiler cannot know that.
		if (auth === undefined) {
			return { type: "refuse", status: 503 };
		}
		switch (answer.type) {
			case "count": {
				return decide({ ...knock, isWithinLimit: await isWithinLimit(headers, env.LIMITER) }, kept);
			}
			case "measure": {
				const small = await smallOf(request);
				return decide({ ...knock, isSmall: small !== undefined }, small ?? kept);
			}
			case "identify": {
				return decide({ ...knock, who: await sessionOf(auth, env.DB, headers) }, kept);
			}
			case "handOver": {
				return { type: "handOver", auth, request: kept };
			}
			default: {
				return answer;
			}
		}
	};

	return decide(
		{
			isHome: isHome(site, SITE_URL),
			isSetUp: auth !== undefined,
			place: placeOf(pathname),
			method,
			site,
			origin: headers.get("origin") ?? undefined,
			fetchSite: headers.get("sec-fetch-site") ?? undefined,
			isJson: isJson(headers),
			isWithinLimit: undefined,
			isSmall: undefined,
			who: undefined,
		},
		request,
	);
};
