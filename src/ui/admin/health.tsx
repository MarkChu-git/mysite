import type { View } from "#/client/admin.ts";

import { Nothing } from "./kit.tsx";

export const Health = ({ view: _view }: { readonly view: View }) => (
	<Nothing>运行状况还在做</Nothing>
);
