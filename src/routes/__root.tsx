import geist from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url";
import {
	createRootRoute,
	HeadContent,
	Outlet,
	Scripts,
	useRouterState,
} from "@tanstack/react-router";
import { useEffect } from "react";

import { LINKS, MAIN, NAME, SITE_URL } from "#/content/site.ts";
import { m } from "#/paraglide/messages.js";
import { getLocale, localizeHref } from "#/paraglide/runtime.js";
import { Bar } from "#/ui/bar.tsx";
import { Missing } from "#/ui/missing.tsx";
import { Footer, SkipLink } from "#/ui/shell.tsx";

import "../styles/global.css";

const address = (locale: "en" | "zh") => `${SITE_URL}${localizeHref("/", { locale })}`;

export const Route = createRootRoute({
	head: () => ({
		meta: [
			{ charSet: "utf-8" },
			{ name: "viewport", content: "width=device-width, initial-scale=1" },
			{ name: "theme-color", content: "#080808" },
			{ title: m.page_title() },
			{ name: "description", content: m.page_description() },
			{ property: "og:type", content: "website" },
			{ property: "og:title", content: m.page_title() },
			{ property: "og:description", content: m.page_description() },
			{ property: "og:url", content: address(getLocale()) },
			{ property: "og:image", content: `${SITE_URL}/share.jpg` },
			{ property: "og:image:width", content: "1200" },
			{ property: "og:image:height", content: "630" },
			{ property: "og:image:alt", content: NAME },
			{ name: "twitter:card", content: "summary_large_image" },
			{
				"script:ld+json": {
					"@context": "https://schema.org",
					"@type": "Person",
					name: NAME,
					url: SITE_URL,
					email: `mailto:${LINKS.email}`,
					sameAs: [LINKS.github, LINKS.linkedin, LINKS.blog],
				},
			},
		],
		links: [
			// Built pages have StyleX's rules in the main stylesheet.
			...(import.meta.env.DEV ? [{ rel: "stylesheet", href: "/virtual:stylex.css" }] : []),
			{
				rel: "preload",
				href: geist,
				as: "font",
				type: "font/woff2",
				crossOrigin: "anonymous",
			},
			{ rel: "icon", href: "/icon.svg", type: "image/svg+xml" },
			{ rel: "canonical", href: address(getLocale()) },
			{ rel: "alternate", hrefLang: "en", href: address("en") },
			{ rel: "alternate", hrefLang: "zh", href: address("zh") },
			{ rel: "alternate", hrefLang: "x-default", href: address("en") },
		],
	}),
	component: Root,
	notFoundComponent: Missing,
});

function Root() {
	const href = useRouterState({ select: ({ location }) => location.href });
	const locale = getLocale();

	useEffect(() => {
		void import("#/client/vitals.ts").then(({ reportVitals }) => {
			reportVitals(locale === "en" ? "/" : "/zh");
		});
	}, [locale]);

	return (
		<html lang={locale}>
			<head>
				<HeadContent />
			</head>
			<body>
				<SkipLink />
				<Bar otherLanguage={localizeHref(href, { locale: locale === "en" ? "zh" : "en" })} />
				<main id={MAIN}>
					<Outlet />
				</main>
				<Footer />
				<Scripts />
			</body>
		</html>
	);
}
