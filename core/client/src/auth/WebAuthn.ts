import { base64UrlToBytes, bytesToBase64Url } from '../utilities/Base64';

import type { WebAuthnAssertionJson, WebAuthnAttestationJson, WebAuthnCreationOptionsJson, WebAuthnCredentialDescriptorJson, WebAuthnRequestOptionsJson } from '@aliasvault/models/webapi';

/**
 * Thrown when the browser or authenticator has no PRF support.
 */
export class WebAuthnNotSupportedError extends Error {
  /**
   * Create the error.
   */
  public constructor() {
    super('WebAuthn PRF extension is not supported');
    this.name = 'WebAuthnNotSupportedError';
  }
}

/**
 * Whether an error is the user cancelling the browser prompt, the app aborting it, or the prompt timing out.
 */
export const isWebAuthnCancel = (error: unknown): boolean => error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'AbortError');

/**
 * The PRF extension input that evaluates a credential with one salt.
 */
export const prfExtension = (salt: Uint8Array<ArrayBuffer>): AuthenticationExtensionsClientInputs => ({ prf: { eval: { first: salt } } }) as AuthenticationExtensionsClientInputs;

/**
 * Base64url of a binary WebAuthn field.
 */
const encode = (buffer: ArrayBuffer): string => bytesToBase64Url(new Uint8Array(buffer));

/**
 * Credential references with their ids as bytes.
 */
const descriptors = (list?: WebAuthnCredentialDescriptorJson[]): PublicKeyCredentialDescriptor[] | undefined =>
  list?.map(item => ({ id: base64UrlToBytes(item.id), type: 'public-key', transports: item.transports as AuthenticatorTransport[] | undefined }));

/**
 * Some passkey providers resolve null instead of rejecting when the user cancels.
 */
const requireCredential = (credential: Credential | null): PublicKeyCredential => {
  if (!credential) {
    throw new DOMException('The operation either timed out or was not allowed.', 'NotAllowedError');
  }
  return credential as PublicKeyCredential;
};

/**
 * Ask the browser to create a discoverable, user verified credential for the server's options.
 */
export async function createCredential(options: WebAuthnCreationOptionsJson, extensions?: AuthenticationExtensionsClientInputs): Promise<PublicKeyCredential> {
  return requireCredential(await navigator.credentials.create({
    publicKey: {
      ...options,
      challenge: base64UrlToBytes(options.challenge),
      user: { ...options.user, id: base64UrlToBytes(options.user.id) },
      pubKeyCredParams: options.pubKeyCredParams.map(param => ({ alg: param.alg, type: 'public-key' })),
      excludeCredentials: descriptors(options.excludeCredentials),
      authenticatorSelection: { ...(options.authenticatorSelection as AuthenticatorSelectionCriteria | undefined), residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
      attestation: options.attestation as AttestationConveyancePreference | undefined,
      extensions,
    },
  }));
}

/**
 * Ask the browser for a user verified assertion of one of the allowed credentials; aborting the signal closes the prompt.
 */
export async function getAssertion(options: WebAuthnRequestOptionsJson, extensions?: AuthenticationExtensionsClientInputs, signal?: AbortSignal): Promise<PublicKeyCredential> {
  return requireCredential(await navigator.credentials.get({
    publicKey: {
      ...options,
      challenge: base64UrlToBytes(options.challenge),
      allowCredentials: descriptors(options.allowCredentials),
      userVerification: 'required',
      extensions,
    },
    signal,
  }));
}

/**
 * A created credential in the JSON form the server verifies. Extension results stay out: they hold the PRF output.
 */
export function attestationToJson(credential: PublicKeyCredential): WebAuthnAttestationJson {
  const response = credential.response as AuthenticatorAttestationResponse;
  return {
    id: credential.id,
    rawId: encode(credential.rawId),
    type: credential.type,
    response: { clientDataJSON: encode(response.clientDataJSON), attestationObject: encode(response.attestationObject), transports: response.getTransports?.() },
    clientExtensionResults: {},
  };
}

/**
 * An assertion in the JSON form the server verifies, without extension results.
 */
export function assertionToJson(credential: PublicKeyCredential): WebAuthnAssertionJson {
  const response = credential.response as AuthenticatorAssertionResponse;
  return {
    id: credential.id,
    rawId: encode(credential.rawId),
    type: credential.type,
    response: {
      clientDataJSON: encode(response.clientDataJSON),
      authenticatorData: encode(response.authenticatorData),
      signature: encode(response.signature),
      userHandle: response.userHandle ? encode(response.userHandle) : undefined,
    },
    clientExtensionResults: {},
  };
}

/**
 * What the PRF extension returned for a credential: whether the authenticator supports it, and the output when it gave one.
 */
export function prfResult(credential: PublicKeyCredential): { supported: boolean; output: Uint8Array | null } {
  const prf = (credential.getClientExtensionResults() as { prf?: { enabled?: boolean; results?: { first?: ArrayBuffer } } }).prf;
  const output = prf?.results?.first ? new Uint8Array(prf.results.first) : null;
  return { supported: output !== null || prf?.enabled === true, output };
}
