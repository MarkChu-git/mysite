import { D1Client } from "@effect/sql-d1";
import { Clock, Context, Effect, Layer, Ref } from "effect";

import { PROJECTS, type ProjectId } from "#/content/projects.ts";
import { LINKS } from "#/content/site.ts";
import { fits, isEdits, TEXT_KEYS } from "#/domain/content-rules.ts";
import type { Both, Content, Edits, Texts } from "#/domain/content.ts";
import { isFresh, nextShown, type Shown } from "#/domain/revisions.ts";

import en from "../../messages/en.json" with { type: "json" };
import zh from "../../messages/zh.json" with { type: "json" };

const textsIn = (messages: Texts): Texts =>
	Object.fromEntries(TEXT_KEYS.map((key) => [key, messages[key]] as const)) as Record<
		keyof Texts,
		string
	>;

const ABOUT: Readonly<Record<ProjectId, Both>> = {
	"always-ontrack": { en: en.project_always_ontrack, zh: zh.project_always_ontrack },
	davloom: { en: en.project_davloom, zh: zh.project_davloom },
	ontask: { en: en.project_ontask, zh: zh.project_ontask },
	"typesafe-mcp": { en: en.project_typesafe_mcp, zh: zh.project_typesafe_mcp },
};

/** What the repository says. Visitors see it wherever the owner changed nothing. */
export const BASE: Content = {
	texts: { en: textsIn(en), zh: textsIn(zh) },
	links: LINKS,
	projects: PROJECTS.map(({ id, name, href }) => ({
		id,
		name,
		href,
		about: ABOUT[id],
		isShown: true,
	})),
};

/** The changes in a row of the database, if they still have the form that this version knows. */
export const editsIn = (data: string): Edits | undefined => {
	const edits: unknown = JSON.parse(data);
	return isEdits(edits) ? edits : undefined;
};

/** Whether visitors can be shown these changes. */
export const isGood = (edits: Edits | undefined): edits is Edits =>
	edits !== undefined && fits(BASE, edits);

interface Kept {
	readonly edits: Edits;
	readonly shown: Shown;
}

/**
 * What the owner changed, for the pages of the visitors.
 *
 * It is at most a minute old, and nobody waits longer than a second for it. When the database is
 * away, visitors keep seeing what was read last. Before the first answer, and when a change no
 * longer fits the site, they see the repository's own texts.
 */
export class Published extends Context.Service<
	Published,
	{ readonly read: Effect.Effect<Edits> }
>()("mysite/Published") {
	static readonly layer = Layer.effect(
		Published,
		Effect.gen(function* () {
			const sql = yield* D1Client.D1Client;
			const kept = yield* Ref.make<Kept>({ edits: {}, shown: { revision: 0, until: 0 } });

			const read = Effect.gen(function* () {
				const now = yield* Clock.currentTimeMillis;
				const before = yield* Ref.get(kept);
				if (isFresh(before.shown, now)) {
					return before.edits;
				}
				const [row] = yield* sql<{
					readonly revision: number;
					readonly data: string;
				}>`SELECT revision, data FROM content ORDER BY revision DESC LIMIT 1`;
				const edits = row ? editsIn(row.data) : {};
				if (!isGood(edits)) {
					yield* Effect.logError("The published content does not fit the site", row?.revision);
				}
				const found: Edits = isGood(edits) ? edits : {};
				// Other requests may have read and written in the meantime.
				return yield* Ref.modify(kept, (last): readonly [Edits, Kept] => {
					const shown = nextShown(last.shown, row?.revision ?? 0, now);
					const next = shown.revision === (row?.revision ?? 0) ? found : last.edits;
					return [next, { edits: next, shown }];
				});
			}).pipe(
				Effect.timeout("1 second"),
				Effect.catch((error) =>
					Effect.logError("The published content could not be read", error).pipe(
						Effect.andThen(Ref.get(kept)),
						Effect.map(({ edits }) => edits),
					),
				),
				Effect.withSpan("Published.read"),
			);

			return Published.of({ read });
		}),
	);
}
