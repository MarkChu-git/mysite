import geist from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url";
import {
	createRootRoute,
	HeadContent,
	Outlet,
	Scripts,
	useRouterState,
} from "@tanstack/react-router";
import { useEffect } from "react";

import { loadLight } from "#/client/light.ts";
import { LINKS, MAIN, NAME, SITE, SITE_URL } from "#/content/site.ts";
import type { Colour } from "#/domain/colours.ts";
import { m } from "#/paraglide/messages.js";
import { getLocale, localizeHref } from "#/paraglide/runtime.js";
import { Bar } from "#/ui/bar.tsx";
import { Missing } from "#/ui/missing.tsx";
import { Footer, SkipLink } from "#/ui/shell.tsx";

import "../styles/global.css";

/** The owner's own pages, which have nothing of the public ones around them. */
const ADMIN = /^\/admin(?:\/|$)/u;

const address = (locale: "en" | "zh") => `${SITE_URL}${localizeHref("/", { locale })}`;

/** What a link to the page shows: cats, in the light of one of the visitors. */
const preview = (light: Colour) => {
	const file = `${SITE_URL}/share/${getLocale()}-${light}`;
	const size = { width: "1200", height: "630" };
	return (
		[
			["image", `${file}.jpg`],
			["image:type", "image/jpeg"],
			["image:width", size.width],
			["image:height", size.height],
			["image:alt", m.page_title()],
			// It moves where that is allowed. Everywhere else there is the picture.
			["video", `${file}.mp4`],
			["video:secure_url", `${file}.mp4`],
			["video:type", "video/mp4"],
			["video:width", size.width],
			["video:height", size.height],
		] as const
	).map(([name, content]) => ({ property: `og:${name}`, content }));
};

export const Route = createRootRoute({
	loader: () => loadLight(),
	head: ({ loaderData: light = "orange" }) => ({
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
			{ property: "og:site_name", content: SITE },
			{ property: "og:locale", content: getLocale() === "en" ? "en_AU" : "zh_CN" },
			...preview(light),
			{ name: "twitter:card", content: "summary_large_image" },
			{
				"script:ld+json": {
					"@context": "https://schema.org",
					"@type": "WebSite",
					name: SITE,
					url: SITE_URL,
					about: {
						"@type": "Person",
						name: NAME,
						url: SITE_URL,
						email: `mailto:${LINKS.email}`,
						sameAs: [LINKS.github, LINKS.linkedin, LINKS.blog],
					},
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
			{ rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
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
	const isAdmin = useRouterState({ select: ({ location }) => ADMIN.test(location.pathname) });
	const locale = getLocale();

	useEffect(() => {
		if (isAdmin) {
			return;
		}
		void import("#/client/vitals.ts").then(({ reportVitals }) => {
			reportVitals(locale === "en" ? "/" : "/zh");
		});
	}, [isAdmin, locale]);

	return (
		<html lang={isAdmin ? "zh-CN" : locale} className={isAdmin ? "dark" : undefined}>
			<head>
				<HeadContent />
			</head>
			<body>
				{!isAdmin && (
					<>
						<SkipLink />
						<Bar otherLanguage={localizeHref(href, { locale: locale === "en" ? "zh" : "en" })} />
					</>
				)}
				<main id={MAIN}>
					<Outlet />
				</main>
				{!isAdmin && <Footer />}
				<Scripts />
			</body>
		</html>
	);
}
