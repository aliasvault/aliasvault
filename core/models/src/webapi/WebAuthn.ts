/**
 * A credential reference inside WebAuthn options (JSON form, ids are base64url).
 */
export type WebAuthnCredentialDescriptorJson = {
  id: string;
  type: string;
  transports?: string[];
}

/**
 * PublicKeyCredentialCreationOptions in their WebAuthn JSON form (binary fields are base64url).
 */
export type WebAuthnCreationOptionsJson = {
  rp: { id?: string; name: string };
  user: { id: string; name: string; displayName: string };
  challenge: string;
  pubKeyCredParams: { type: string; alg: number }[];
  timeout?: number;
  excludeCredentials?: WebAuthnCredentialDescriptorJson[];
  authenticatorSelection?: { authenticatorAttachment?: string; residentKey?: string; requireResidentKey?: boolean; userVerification?: string };
  attestation?: string;
}

/**
 * PublicKeyCredentialRequestOptions in their WebAuthn JSON form (binary fields are base64url).
 */
export type WebAuthnRequestOptionsJson = {
  challenge: string;
  timeout?: number;
  rpId?: string;
  allowCredentials?: WebAuthnCredentialDescriptorJson[];
  userVerification?: string;
}

/**
 * A created credential (attestation response) in its WebAuthn JSON form. Extension results are never sent: they
 * would carry the PRF output.
 */
export type WebAuthnAttestationJson = {
  id: string;
  rawId: string;
  type: string;
  response: { clientDataJSON: string; attestationObject: string; transports?: string[] };
  clientExtensionResults: Record<string, never>;
}

/**
 * An assertion response in its WebAuthn JSON form, without extension results.
 */
export type WebAuthnAssertionJson = {
  id: string;
  rawId: string;
  type: string;
  response: { clientDataJSON: string; authenticatorData: string; signature: string; userHandle?: string };
  clientExtensionResults: Record<string, never>;
}

/**
 * Response of POST /v2/UnlockMethod/passkey/options.
 */
export type WebAuthnOptionsResponse = {
  options: WebAuthnCreationOptionsJson;
}

/**
 * Request of POST /v2/UnlockMethod/passkey/options: the master password proof for the challenge of GET /v2/UnlockMethod/passkey/initiate.
 */
export type PasskeyUnlockOptionsRequest = {
  clientPublicEphemeral: string;
  clientSessionProof: string;
}

/**
 * Response of POST /v2/Auth/passkey-login/options.
 */
export type PasskeyLoginOptionsResponse = {
  options: WebAuthnRequestOptionsJson;
  loginSessionId: string;
}

/**
 * Request of POST /v2/Auth/passkey-login.
 */
export type PasskeyLoginRequest = {
  loginSessionId: string;
  credential: WebAuthnAssertionJson;
  rememberMe: boolean;
}

/**
 * Response of POST /v2/Auth/passkey-login: the account the passkey belongs to and the session tokens.
 */
export type PasskeyLoginResponse = {
  username: string;
  token: { token: string; refreshToken: string };
}

/**
 * Request of POST /v2/UnlockMethod/passkey.
 */
export type PasskeyUnlockEnrollRequest = {
  encryptedName: string;
  credential: WebAuthnAttestationJson;
  encryptedAccountKey: string;
  encryptedAccountKeyAlgorithm: string;
}
