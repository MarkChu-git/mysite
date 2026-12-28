import { PROJECTS, type ProjectId } from "#/content/projects.ts";
import { arrange, type Edits, type Project } from "#/domain/content.ts";
import { m } from "#/paraglide/messages.js";

/** What each project is. */
const DESCRIPTIONS: Readonly<Record<ProjectId, typeof m.project_davloom>> = {
	"always-ontrack": m.project_always_ontrack,
	davloom: m.project_davloom,
	ontask: m.project_ontask,
	"typesafe-mcp": m.project_typesafe_mcp,
};

/** The projects to show, with what the owner changed about them. */
export const projectsWith = (edits: Edits): readonly Project[] =>
	arrange(
		PROJECTS.map(({ id, name, href }) => {
			const say = DESCRIPTIONS[id];
			return {
				id,
				name,
				href,
				about: { en: say({}, { locale: "en" }), zh: say({}, { locale: "zh" }) },
				isShown: true,
			};
		}),
		edits,
	).filter(({ isShown }) => isShown);
