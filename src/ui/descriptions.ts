import type { ProjectId } from "#/content/projects.ts";
import { m } from "#/paraglide/messages.js";

/** What each project is, in the language of the page. */
export const DESCRIPTIONS: Readonly<Record<ProjectId, () => string>> = {
	"always-ontrack": m.project_always_ontrack,
	davloom: m.project_davloom,
	ontask: m.project_ontask,
	"typesafe-mcp": m.project_typesafe_mcp,
};
