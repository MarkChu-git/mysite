import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import { expect, test } from "vite-plus/test";

import { ARIA_STYLES } from "../../src/server/security.ts";

/**
 * What a file of React Aria puts into a `<style>`, which it writes with no more than one name in
 * it.
 */
const styleOf = (file: string): string => {
	const source = readFileSync(
		new URL(`../../node_modules/react-aria/dist/private/${file}.mjs`, import.meta.url),
		"utf8",
	);
	const [, text = ""] = /textContent = `([^`]*)`/u.exec(source) ?? [];
	const [, name = ""] = /PRESSABLE_ATTRIBUTE = '([^']+)'/u.exec(source) ?? [];
	return text.replaceAll(/\$\{[^}]+\}/gu, name).trim();
};

test("SHELL-09 the only styles that a script may add are those of React Aria", () => {
	const hashes = ["interactions/usePress", "overlays/usePreventScroll"].map(
		(file) => `'sha256-${createHash("sha256").update(styleOf(file)).digest("base64")}'`,
	);
	expect(ARIA_STYLES).toBe(hashes.join(" "));
});
