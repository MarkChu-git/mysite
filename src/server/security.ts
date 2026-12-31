/** The headers every response carries, and the policy that decides what a page may run. */

/**
 * The two rules that React Aria writes into the admin pages: how a finger scrolls from a button,
 * and that nothing scrolls behind an open drawer on an iPhone.
 */
export const ARIA_STYLES = [
	"'sha256-38RhXrc7EdReTKsOm23ZPOCUgniTUUcjky8QOOrQx6o='",
	"'sha256-gYiS/BvZvRcK27JIXTuwhZ3hs2+VJ1X+2gUlE+farlg='",
].join(" ");

/** The development server puts styles into the page with scripts. Built pages link to files. */
const STYLES = import.meta.env.DEV
	? "style-src 'self' 'unsafe-inline'"
	: `style-src 'self' ${ARIA_STYLES}`;

const POLICY = (nonce: string): string =>
	[
		"default-src 'none'",
		`script-src 'nonce-${nonce}' 'strict-dynamic'`,
		STYLES,
		// React writes `style` attributes for values that only exist at run time.
		"style-src-attr 'unsafe-inline'",
		"font-src 'self'",
		"img-src 'self' data:",
		import.meta.env.DEV ? "connect-src 'self' ws:" : "connect-src 'self'",
		"worker-src 'none'",
		"manifest-src 'self'",
		"base-uri 'none'",
		"form-action 'none'",
		"frame-ancestors 'none'",
		"upgrade-insecure-requests",
	].join("; ");

const HEADERS = {
	"strict-transport-security": "max-age=63072000; includeSubDomains; preload",
	"x-content-type-options": "nosniff",
	"x-frame-options": "DENY",
	"referrer-policy": "strict-origin-when-cross-origin",
	"permissions-policy": "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
	"cross-origin-opener-policy": "same-origin",
	"cross-origin-embedder-policy": "require-corp",
	"cross-origin-resource-policy": "same-origin",
} as const;

export const makeNonce = (): string => crypto.randomUUID().replaceAll("-", "");

export const secure = (response: Response, nonce: string): Response => {
	const secured = new Response(response.body, response);
	for (const [name, value] of Object.entries(HEADERS)) {
		secured.headers.set(name, value);
	}
	secured.headers.set("content-security-policy", POLICY(nonce));
	return secured;
};
