/// <reference types="@cloudflare/vitest-plugin/types" />
import type { D1Migration } from "@cloudflare/vitest-plugin";

import type { Bindings } from "#/server/app.ts";

declare global {
	namespace Cloudflare {
		interface Env extends Bindings {
			readonly MIGRATIONS: D1Migration[];
		}
	}
}
