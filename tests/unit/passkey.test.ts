import { expect, test } from "vite-plus/test";

import { deviceName } from "#/domain/passkey.ts";

test.each([
	["Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)", 5, "iPhone"],
	["Mozilla/5.0 (iPad; CPU OS 12_0 like Mac OS X)", 5, "iPad"],
	["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5, "iPad"],
	["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 1, "Mac"],
	["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0, "Mac"],
	["Mozilla/5.0 (Linux; Android 16; Pixel 9)", 5, "Android"],
	["Mozilla/5.0 (Windows NT 10.0; Win64; x64)", 10, "Windows"],
	["Mozilla/5.0 (X11; CrOS x86_64 14541.0.0)", 0, "Chromebook"],
	["Mozilla/5.0 (X11; Linux x86_64)", 0, "Linux"],
	["something new", 0, "其他设备"],
])("ADMIN-49 %s with %i fingers is called %j", (userAgent, touchPoints, name) => {
	expect(deviceName(userAgent, touchPoints)).toBe(name);
});
