/** A phone with a face to recognise, in a few lines: it makes passkeys and signs with them. */
import type {
	AuthenticationResponseJSON,
	PublicKeyCredentialCreationOptionsJSON,
	PublicKeyCredentialRequestOptionsJSON,
	RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { isoBase64URL, isoCBOR } from "@simplewebauthn/server/helpers";

type Bytes = Uint8Array<ArrayBuffer>;

const text = (words: string): Bytes => new TextEncoder().encode(words);
const join = (...parts: readonly Uint8Array[]): Bytes =>
	Uint8Array.from(parts.flatMap((part) => [...part]));
const hash = async (bytes: Bytes): Promise<Bytes> =>
	new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));

/** ASN.1 wants no needless zeros in front, but one when the number would look negative. */
const integer = (bytes: Uint8Array): Bytes => {
	const start = bytes.findIndex((byte) => byte !== 0);
	const digits = bytes.slice(start);
	const whole = (digits[0] ?? 0) > 127 ? join(Uint8Array.of(0), digits) : join(digits);
	return join(Uint8Array.of(2, whole.length), whole);
};

const PRESENT = 1;
const RECOGNISED = 4;
const NEW_KEY = 64;

export interface Phone {
	readonly create: (
		options: PublicKeyCredentialCreationOptionsJSON,
	) => Promise<RegistrationResponseJSON>;
	readonly sign: (
		options: PublicKeyCredentialRequestOptionsJSON,
	) => Promise<AuthenticationResponseJSON>;
}

export const makePhone = async (origin: string, isRecognised = true): Promise<Phone> => {
	const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
		"sign",
		"verify",
	]);
	const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
	const key = isoCBOR.encode(
		new Map<number, number | Uint8Array>([
			[1, 2],
			[3, -7],
			[-1, 1],
			[-2, raw.slice(1, 33)],
			[-3, raw.slice(33)],
		]),
	);
	const rawId = crypto.getRandomValues(new Uint8Array(16));
	const id = isoBase64URL.fromBuffer(rawId);
	const flags = PRESENT + (isRecognised ? RECOGNISED : 0);
	const said = (type: string, challenge: string): Bytes =>
		text(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
	const seen = async (more: number, ...rest: readonly Uint8Array[]): Promise<Bytes> =>
		join(
			await hash(text(new URL(origin).hostname)),
			Uint8Array.of(flags + more, 0, 0, 0, 0),
			...rest,
		);
	const answer = { id, rawId: id, type: "public-key", clientExtensionResults: {} } as const;
	return {
		create: async ({ challenge }) => {
			const authData = await seen(NEW_KEY, new Uint8Array(16), Uint8Array.of(0, 16), rawId, key);
			const attestation = new Map<string, string | Uint8Array | Map<string, string>>([
				["fmt", "none"],
				["attStmt", new Map<string, string>()],
				["authData", authData],
			]);
			return {
				...answer,
				response: {
					clientDataJSON: isoBase64URL.fromBuffer(said("webauthn.create", challenge)),
					attestationObject: isoBase64URL.fromBuffer(join(isoCBOR.encode(attestation))),
					transports: ["internal"],
				},
			};
		},
		sign: async ({ challenge }) => {
			const client = said("webauthn.get", challenge);
			const authData = await seen(0);
			const signature = new Uint8Array(
				await crypto.subtle.sign(
					{ name: "ECDSA", hash: "SHA-256" },
					pair.privateKey,
					join(authData, await hash(client)),
				),
			);
			const numbers = join(integer(signature.slice(0, 32)), integer(signature.slice(32)));
			return {
				...answer,
				response: {
					clientDataJSON: isoBase64URL.fromBuffer(client),
					authenticatorData: isoBase64URL.fromBuffer(authData),
					signature: isoBase64URL.fromBuffer(join(Uint8Array.of(48, numbers.length), numbers)),
				},
			};
		},
	};
};
