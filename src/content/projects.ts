import type { Item } from "#/domain/pipeline.ts";

export interface Project extends Item {
	readonly name: string;
	readonly href: string;
}

const repository = (name: string) => `https://github.com/MarkChu-git/${name}`;

/** Public repositories in the order `ls` lists them, which is what the pipeline reads. */
export const PROJECTS = [
	{
		id: "ai-resume-match",
		name: "AI Resume Match",
		topics: ["ai"],
		updated: "2026-06-05",
		href: repository("AI-Resume-Match"),
	},
	{
		id: "always-ontrack",
		name: "Always-OnTrack",
		topics: ["ai", "study"],
		updated: "2026-12-17",
		href: repository("Always-Ontrack"),
	},
	{
		id: "blog",
		name: "Blog",
		topics: ["web"],
		updated: "2026-12-22",
		href: "https://me.markchu.work",
	},
	{
		id: "davloom",
		name: "davloom",
		topics: ["infra"],
		updated: "2026-12-11",
		href: repository("davloom"),
	},
	{
		id: "fit1051-wiki",
		name: "FIT1051 Wiki",
		topics: ["web", "study"],
		updated: "2026-06-08",
		href: repository("fit1051-wiki"),
	},
	{
		id: "google-forms-ai",
		name: "Google Forms AI",
		topics: ["ai", "study"],
		updated: "2026-05-26",
		href: repository("google-forms-ai"),
	},
	{
		id: "ontrack-pair-relay",
		name: "OnTrack Pair Relay",
		topics: ["infra", "study"],
		updated: "2026-08-21",
		href: repository("ontrack-pair-relay"),
	},
	{
		id: "typesafe-mcp",
		name: "typesafe-mcp",
		topics: ["ai", "infra"],
		updated: "2026-12-21",
		href: repository("typesafe-mcp"),
	},
] as const satisfies readonly Project[];

export type ProjectId = (typeof PROJECTS)[number]["id"];
