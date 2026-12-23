import * as stylex from "@stylexjs/stylex";

import { m } from "#/paraglide/messages.js";
import { localizeHref } from "#/paraglide/runtime.js";

import { quietControl } from "./controls.ts";
import { page, type } from "./type.ts";

export const Missing = () => (
	<div {...stylex.props(page.column, styles.dark)}>
		<h1 {...stylex.props(type.statement)}>{m.missing_title()}</h1>
		<a href={localizeHref("/")} {...stylex.props(type.lead, quietControl.link)}>
			{m.missing_home()}
		</a>
	</div>
);

const styles = stylex.create({
	dark: { display: "grid", alignContent: "center", gap: "0.5rem", minHeight: "70svh" },
});
