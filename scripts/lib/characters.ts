/** Everything that Latin fonts do not have: Chinese characters and the marks set with them. */
const CHINESE = /[\u3000-\u303F\u4E00-\u9FFF\uFF00-\uFFEF]/gu;

/** Each Chinese character in a text once, in order. */
export const chineseIn = (text: string): readonly string[] =>
	[...new Set(text.match(CHINESE))].toSorted();

/** Whether a `unicode-range` holds a character. */
export const covers = (range: string, character: string): boolean => {
	const code = character.codePointAt(0) ?? 0;
	return range.split(",").some((part) => {
		const [from = "", to = from] = part.trim().replace(/^U\+/iu, "").split("-");
		return code >= Number.parseInt(from, 16) && code <= Number.parseInt(to, 16);
	});
};
