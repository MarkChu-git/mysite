import { Effect } from "effect";
import { FetchHttpClient } from "effect/http";
/** The browser's side of the API contract. Requests, answers and errors all have their types. */
import { AtomHttpApi } from "effect/reactivity";
import * as Atom from "effect/reactivity/Atom";

import { Api } from "#/server/contract.ts";

export class Client extends AtomHttpApi.Service<Client>()("mysite/Client", {
	api: Api,
	httpClient: FetchHttpClient.layer,
	transformResponse: (answer) => Effect.timeout(answer, "8 seconds"),
}) {}

export const postsAtom = Atom.withServerValueInitial(Client.query("writing", "latest", {}));
export const spectrumAtom = Atom.withServerValueInitial(Client.query("spectrum", "read", {}));
export const leaveAtom = Client.mutation("spectrum", "leave");
