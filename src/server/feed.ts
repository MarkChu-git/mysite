import { Schema } from "effect";
import { XMLParser } from "fast-xml-parser";
import { SyntaxValidator } from "fast-xml-validator";

import { Post } from "./contract.ts";

const LIMIT = 3;

const parser = new XMLParser({
	ignoreAttributes: true,
	parseTagValue: false,
	isArray: (name) => name === "item",
});

const Feed = Schema.Struct({
	rss: Schema.Struct({
		channel: Schema.Struct({ item: Schema.optionalKey(Schema.Array(Schema.Unknown)) }),
	}),
});
const Item = Schema.Struct({
	// Some text, and nothing that starts a tag. `a < b` is a title like any other.
	title: Schema.String.check(Schema.isPattern(/^(?![\s\S]*<[a-z!/])\s*\S/iu)),
	link: Schema.String,
	pubDate: Schema.String,
});
const isFeed = Schema.is(Feed);
const isItem = Schema.is(Item);
const isPost = Schema.is(Post);

/** Keeps the entries that are safe to show, newest first. `undefined` if the text is not a feed. */
export const parseFeed = (xml: string): readonly Post[] | undefined => {
	let feed: unknown;
	try {
		// The parser alone would read half a feed as a feed without posts.
		SyntaxValidator.validate(xml);
		feed = parser.parse(xml);
	} catch {
		return undefined;
	}
	if (!isFeed(feed)) {
		return undefined;
	}
	return (feed.rss.channel.item ?? [])
		.filter(isItem)
		.map(({ title, link, pubDate }) => ({ title, link, time: Date.parse(pubDate) }))
		.filter(({ time }) => !Number.isNaN(time))
		.toSorted((a, b) => b.time - a.time)
		.map(({ title, link, time }) => ({
			title: title.trim(),
			href: link.trim(),
			date: new Date(time).toISOString().slice(0, 10),
		}))
		.filter(isPost)
		.slice(0, LIMIT);
};
