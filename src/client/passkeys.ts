/** Signing in with a face or a finger, and the list of the devices that can. */
import {
	startAuthentication,
	startRegistration,
	type PublicKeyCredentialCreationOptionsJSON,
	type PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/browser";
import { queryOptions } from "@tanstack/react-query";

import { deviceName, type Passkey } from "#/domain/passkey.ts";

import { post, RefusedError } from "./admin.ts";

export { browserSupportsWebAuthn as hasPasskeys } from "@simplewebauthn/browser";

const get = async <T>(path: string): Promise<T> => {
	const response = await fetch(`/api/auth/passkey/${path}`);
	if (!response.ok) {
		throw new RefusedError(response.status);
	}
	return response.json();
};

export const passkeys = queryOptions({
	queryKey: ["admin", "passkeys"],
	queryFn: () => get<readonly Passkey[]>("list-user-passkeys"),
});

export const unlock = async (): Promise<void> => {
	const optionsJSON = await get<PublicKeyCredentialRequestOptionsJSON>(
		"generate-authenticate-options",
	);
	await post("passkey/verify-authentication", {
		response: await startAuthentication({ optionsJSON }),
	});
};

export const addPasskey = async (): Promise<void> => {
	const optionsJSON = await get<PublicKeyCredentialCreationOptionsJSON>(
		"generate-register-options",
	);
	await post("passkey/verify-registration", {
		response: await startRegistration({ optionsJSON }),
		name: deviceName(navigator.userAgent, navigator.maxTouchPoints),
	});
};

/** Every other device is signed out by this, since the one that was lost may be among them. */
export const removePasskey = async (id: string): Promise<void> => {
	await post("passkey/delete-passkey", { id });
};
