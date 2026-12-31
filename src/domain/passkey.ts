/** What the server says about one passkey. There is more, which nobody has to see. */
export interface Passkey {
	readonly id: string;
	readonly name: string | null;
	readonly createdAt: string;
}

const DEVICES: readonly (readonly [RegExp, string])[] = [
	[/iPhone/u, "iPhone"],
	[/iPad/u, "iPad"],
	[/Android/u, "Android"],
	[/Macintosh/u, "Mac"],
	[/Windows/u, "Windows"],
	[/CrOS/u, "Chromebook"],
	[/Linux/u, "Linux"],
];

/** What a new passkey is called, so that a lost device can be found in the list. */
export const deviceName = (userAgent: string, touchPoints: number): string => {
	const name = DEVICES.find(([pattern]) => pattern.test(userAgent))?.[1] ?? "其他设备";
	// An iPad says that it is a Mac. No Mac can be touched with more than one finger.
	return name === "Mac" && touchPoints > 1 ? "iPad" : name;
};
