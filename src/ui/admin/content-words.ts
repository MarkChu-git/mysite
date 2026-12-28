/** How the editor calls the parts of the site, and what it says when one of them is not right. */
import type { Problem } from "#/domain/content-rules.ts";
import type { Content, Language, Links, TextKey } from "#/domain/content.ts";

export const LANGUAGE_NAMES: Readonly<Record<Language, string>> = { en: "英文", zh: "中文" };

export const TEXT_NAMES: Readonly<Record<TextKey, string>> = {
	page_title: "网页标题",
	page_description: "网页介绍",
	summary: "首页简介",
	mark_note: "markOS 注释",
	projects_title: "项目标题",
	grains_title: "每天标题",
	grains_detail: "图注一",
	grains_source: "图注二",
	light_title: "颜色标题",
	contact_title: "联系标题",
};

export const LINK_NAMES: Readonly<Record<keyof Links, string>> = {
	blog: "博客",
	github: "GitHub",
	linkedin: "LinkedIn",
	email: "邮箱",
};

/** Says what is wrong in a field. */
export const sayProblem = ({ reason, detail = "" }: Problem): string => {
	switch (reason) {
		case "empty": {
			return "这里不能空着";
		}
		case "line": {
			return "不能换行，也不能有看不见的字符";
		}
		case "long": {
			return `太长了，最多 ${detail} 个字`;
		}
		case "stop": {
			return "标题结尾不加句号";
		}
		case "untranslated": {
			return "这一栏要写中文";
		}
		case "brace": {
			return "有个花括号没写对，检查一下标记";
		}
		case "missing": {
			return `少了 ${detail}，原文里有`;
		}
		case "twice": {
			return `${detail} 只能出现一次`;
		}
		case "unknown": {
			return `原文里没有 ${detail}，不能用`;
		}
		case "unpaired": {
			return `${detail} 没有配对`;
		}
		case "nested": {
			return `${detail} 不能放在别的标记里面`;
		}
		case "hollow": {
			return `${detail} 后面要有字`;
		}
		case "address": {
			return "要填 https:// 开头的完整地址";
		}
		case "email": {
			return "邮箱写得不对";
		}
		case "id": {
			return "这个项目的编号有问题，删掉重新加一个";
		}
		case "none-shown": {
			return "至少要显示一个项目";
		}
		case "many": {
			return `最多放 ${detail} 个项目`;
		}
	}
};

interface Said {
	readonly name: string;
	readonly value: string;
}

/** One of the `differences` between two versions: what it is called, and what it says in one. */
export const sayField = (content: Content, field: string): Said => {
	const [part, one = "", two = ""] = field.split(".");
	switch (part) {
		case "texts": {
			const language = one as Language;
			const key = two as TextKey;
			return {
				name: `${TEXT_NAMES[key]}（${LANGUAGE_NAMES[language]}）`,
				value: content.texts[language][key],
			};
		}
		case "links": {
			const key = one as keyof Links;
			return { name: LINK_NAMES[key], value: content.links[key] };
		}
		case "projects": {
			const project = content.projects.find(({ id }) => id === one);
			return project
				? {
						name: `项目 ${project.name}`,
						value: `${project.isShown ? "" : "不显示，"}${project.about.zh} / ${project.about.en} / ${project.href}`,
					}
				: { name: "一个项目", value: "没有了" };
		}
		default: {
			return {
				name: "项目的顺序",
				value: content.projects.map(({ name }) => name).join("、"),
			};
		}
	}
};
