interface Project {
	readonly id: string;
	readonly name: string;
	readonly href: string;
}

const repository = (name: string) => `https://github.com/MarkChu-git/${name}`;

/** Work that anyone can open, the latest first. */
export const PROJECTS = [
	{
		id: "typesafe-mcp",
		name: "typesafe-mcp",
		href: repository("typesafe-mcp"),
	},
	{
		id: "always-ontrack",
		name: "Always-OnTrack",
		href: repository("Always-Ontrack"),
	},
	{
		id: "davloom",
		name: "davloom",
		href: repository("davloom"),
	},
	{
		id: "ontask",
		name: "OnTask",
		href: "https://demo.ontask.my",
	},
] as const satisfies readonly Project[];

export type ProjectId = (typeof PROJECTS)[number]["id"];
