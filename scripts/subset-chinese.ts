/**
 * Fetches Source Han Sans (Noto Sans SC) with only the characters that this site says in Chinese,
 * in every weight it uses. Run it after a change to the Chinese text: `bun run font:zh`.
 */
import zh from "../messages/zh.json" with { type: "json" };
import { chineseIn } from "../src/domain/characters.ts";

const text = chineseIn(JSON.stringify(zh)).join("");
const address = new URL("https://fonts.googleapis.com/css2");
address.searchParams.set("family", "Noto Sans SC:wght@400..700");
address.searchParams.set("text", text);
// The service answers with the newest format only to a browser that it knows to understand it.
const headers = {
	"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140 Safari/537.36",
};

const answer = await fetch(address, { headers });
const css = await answer.text();
const file = /url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\) format\('woff2'\)/u.exec(css)?.[1];
const range = /unicode-range: ([^;]+);/u.exec(css)?.[1];
if (file === undefined || range === undefined) {
	throw new Error(`Not the answer that was expected: ${css.slice(0, 200)}`);
}
const font = await fetch(file);
if (!font.ok) {
	throw new Error(`The font answers ${font.status}`);
}
await Bun.write("src/fonts/source-han-sans.woff2", await font.arrayBuffer());
await Bun.write(
	"src/fonts/source-han-sans.css",
	`/* Made by scripts/subset-chinese.ts. */
@font-face {
	font-family: "Source Han Sans";
	font-weight: 400 700;
	font-display: swap;
	src: url("./source-han-sans.woff2") format("woff2");
	unicode-range: ${range};
}
`,
);
console.log(`${text.length} characters`);
