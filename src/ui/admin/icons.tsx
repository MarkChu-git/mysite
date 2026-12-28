/** Small signs for browsers, systems, robots and countries. */
import * as stylex from "@stylexjs/stylex";
import {
	AppWindow,
	Bot,
	CornerDownRight,
	Globe,
	Grid2x2,
	Monitor,
	Search,
	Smartphone,
	Tablet,
	Terminal,
	type LucideIcon,
} from "lucide-react";
import {
	siAndroid,
	siAnthropic,
	siApple,
	siBaidu,
	siBytedance,
	siDiscord,
	siDuckduckgo,
	siFacebook,
	siFirefoxbrowser,
	siGithub,
	siGoogle,
	siGooglechrome,
	siLinux,
	siOpera,
	siPerplexity,
	siSafari,
	siSamsung,
	siSemrush,
	siTelegram,
	siX,
	type SimpleIcon,
} from "simple-icons";

import { look } from "./look.stylex.ts";

type Sign = SimpleIcon | LucideIcon;

/** The first word that is in a name decides. */
const SIGNS: readonly (readonly [word: string, sign: Sign])[] = [
	["google", siGoogle],
	["bing", Search],
	["yandex", Search],
	["duckduck", siDuckduckgo],
	["baidu", siBaidu],
	["bytespider", siBytedance],
	["gptbot", Bot],
	["claude", siAnthropic],
	["anthropic", siAnthropic],
	["perplexity", siPerplexity],
	["semrush", siSemrush],
	["applebot", siApple],
	["telegram", siTelegram],
	["discord", siDiscord],
	["facebook", siFacebook],
	["meta-", siFacebook],
	["twitter", siX],
	["t.co", siX],
	["x.com", siX],
	["github", siGithub],
	["samsung", siSamsung],
	["opera", siOpera],
	["edge", AppWindow],
	["chrome", siGooglechrome],
	["firefox", siFirefoxbrowser],
	["safari", siSafari],
	["curl", Terminal],
	["python", Terminal],
	["go-http", Terminal],
	["android", siAndroid],
	["ios", siApple],
	["mac", siApple],
	["windows", Grid2x2],
	["linux", siLinux],
	["ubuntu", siLinux],
	["bot", Bot],
	["crawler", Bot],
];

const isBrand = (sign: Sign): sign is SimpleIcon => "path" in sign;

export const Icon = ({ of: Sign }: { readonly of: Sign }) =>
	isBrand(Sign) ? (
		<svg viewBox="0 0 24 24" aria-hidden="true" {...stylex.props(styles.icon)}>
			<path d={Sign.path} fill="currentColor" />
		</svg>
	) : (
		<Sign aria-hidden="true" strokeWidth={1.75} {...stylex.props(styles.icon)} />
	);

export const NamedIcon = ({ name }: { readonly name: string }) => {
	const low = name.toLowerCase();
	const sign = SIGNS.find(([word]) => low.includes(word))?.[1];
	return <Icon of={sign ?? (name === "" ? CornerDownRight : Globe)} />;
};

const DEVICES: Readonly<Record<string, LucideIcon>> = {
	desktop: Monitor,
	mobile: Smartphone,
	tablet: Tablet,
};
export const DeviceIcon = ({ device }: { readonly device: string }) => (
	<Icon of={DEVICES[device] ?? Globe} />
);

/** Two letters become the flag of the country they stand for. */
export const Flag = ({ name }: { readonly name: string }) =>
	/^[A-Z]{2}$/u.test(name) && name !== "XX" ? (
		<span aria-hidden="true" {...stylex.props(styles.flag)}>
			{name.replaceAll(/[A-Z]/gu, (letter) =>
				String.fromCodePoint(0x1_F1_A5 + (letter.codePointAt(0) ?? 0)),
			)}
		</span>
	) : (
		<Icon of={Globe} />
	);

const styles = stylex.create({
	icon: { flexShrink: 0, width: 14, height: 14, color: look.quiet },
	flag: { flexShrink: 0, width: 16, fontSize: 14, lineHeight: 1, textAlign: "center" },
});
