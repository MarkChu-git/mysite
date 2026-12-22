import { describe, expect, it } from "vite-plus/test";

import { parseFeed } from "#/server/writing.ts";

const entry = (fields: Readonly<Record<string, string>>): string =>
	`<item>${Object.entries({
		title: "A post",
		link: "https://me.markchu.work/posts/a",
		pubDate: "Tue, 01 Dec 2026 08:00:00 GMT",
		...fields,
	})
		.map(([name, value]) => (value === "-" ? "" : `<${name}>${value}</${name}>`))
		.join("")}</item>`;
const feed = (...items: readonly string[]): string =>
	`<?xml version="1.0"?><rss version="2.0"><channel><title>Blog</title>${items.join("")}</channel></rss>`;

describe("the blog's feed", () => {
	it("WRITE-01 gives the three newest posts, whatever their order", () => {
		const posts = parseFeed(
			feed(
				...[3, 9, 1, 7].map((day) =>
					entry({ title: `Day ${day}`, pubDate: `0${day} Dec 2026 23:30:00 GMT` }),
				),
			),
		);
		expect(posts).toStrictEqual(
			[9, 7, 3].map((day) => ({
				title: `Day ${day}`,
				href: "https://me.markchu.work/posts/a",
				date: `2026-12-0${day}`,
			})),
		);
	});

	it("reads one post, escaped text and CDATA", () => {
		expect(parseFeed(feed(entry({ title: " Tools &amp; light " })))?.[0]?.title).toBe(
			"Tools & light",
		);
		expect(parseFeed(feed(entry({ title: "<![CDATA[A & B]]>" })))?.[0]?.title).toBe("A & B");
	});

	it("keeps a title that looks like a number as text", () => {
		expect(parseFeed(feed(entry({ title: "2026" })))?.[0]?.title).toBe("2026");
	});

	it("has no posts when the feed has none", () => {
		expect(parseFeed(feed())).toStrictEqual([]);
	});

	it.each([
		["a script in the title", { title: "<![CDATA[<script>alert(1)</script>]]>" }],
		["an escaped script in the title", { title: "&lt;img src=x onerror=alert(1)&gt;" }],
		["a script as its address", { link: "javascript:alert(1)" }],
		["plain http", { link: "http://me.markchu.work/a" }],
		["another site", { link: "https://evil.example/" }],
		["a site that starts the same", { link: "https://me.markchu.work.evil.example/" }],
		["no title", { title: "-" }],
		["an empty title", { title: "  " }],
		["no address", { link: "-" }],
		["no date", { pubDate: "-" }],
		["a date that is not one", { pubDate: "yesterday" }],
	])("WRITE-02 drops an entry with %s, and keeps the rest", (_case, fields) => {
		expect(
			parseFeed(feed(entry(fields), entry({ title: "Good" })))?.map(({ title }) => title),
		).toStrictEqual(["Good"]);
	});

	it.each([
		["a web page", "<!doctype html><html><body>Hello</body></html>"],
		["nothing", ""],
		["another kind of feed", "<feed><entry><title>x</title></entry></feed>"],
		["broken XML", "<rss><channel><item></rss>"],
	])("WRITE-02 knows that %s is not the feed", (_case, text) => {
		expect(parseFeed(text)).toBeUndefined();
	});

	it("WRITE-02 does not expand entities that the feed defines itself", () => {
		const bomb = `<!DOCTYPE rss [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;"><!ENTITY c "&b;&b;&b;&b;&b;&b;&b;&b;">]>${feed(entry({ title: "&c;" })).slice(21)}`;
		expect(JSON.stringify(parseFeed(bomb) ?? []).length).toBeLessThan(400);
	});
});
