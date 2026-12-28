/** How the editor calls the parts of the site, and what it says when one of them is not right. */
import type { Problem } from "#/domain/content-rules.ts";
import type { Content, Language, Links, TextKey } from "#/domain/content.ts";

export const LANGUAGE_NAMES: Readonly<Record<Language, string>> = { en: "英文", zh: "中文" };

export const TEXT_NAMES: Readonly<Record<TextKey, string>> = {
	page_title: "网页标题",
	page_description: "网页描述",
	summary: "首页简介",
	mark_note: "markOS 注释",
	projects_title: "项目标题",
	grains_title: "贡献图标题",
	grains_detail: "贡献图图注 1",
	grains_source: "贡献图图注 2",
	light_title: "光谱标题",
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
			return "必填";
		}
		case "line": {
			return "不能包含换行或不可见字符";
		}
		case "long": {
			return `不能超过 ${detail} 个字符`;
		}
		case "stop": {
			return "标题末尾不应有句号";
		}
		case "untranslated": {
			return "应为中文";
		}
		case "brace": {
			return "花括号格式错误";
		}
		case "missing": {
			return `缺少标记 ${detail}`;
		}
		case "twice": {
			return `标记 ${detail} 只能出现一次`;
		}
		case "unknown": {
			return `未知标记 ${detail}`;
		}
		case "unpaired": {
			return `标记 ${detail} 未配对`;
		}
		case "nested": {
			return `标记 ${detail} 不能嵌套`;
		}
		case "hollow": {
			return `标记 ${detail} 内没有文字`;
		}
		case "address": {
			return "应为 https:// 开头的完整 URL";
		}
		case "email": {
			return "邮箱格式错误";
		}
		case "id": {
			return "项目 ID 无效，请删除后重新创建";
		}
		case "none-shown": {
			return "至少显示一个项目";
		}
		case "many": {
			return `最多 ${detail} 个项目`;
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
						value: `${project.isShown ? "" : "已隐藏 / "}${project.about.zh} / ${project.about.en} / ${project.href}`,
					}
				: { name: "项目", value: "已删除" };
		}
		default: {
			return {
				name: "项目顺序",
				value: content.projects.map(({ name }) => name).join("、"),
			};
		}
	}
};
