/**
 * Type definitions for WebAuthn injection script
 * These types ensure type safety for the credential objects we create
 */

/**
 * Internal credential format from provider (base64 encoded)
 */
export type ProviderCreateCredential = {
  id: string;
  rawId: string;
  clientDataJSON: string;
  attestationObject: string;
  authenticatorData: string;
  publicKey: string;
  publicKeyAlgorithm: number;
  extensions?: ProviderCreateCredentialExtensions;
};

export type ProviderGetCredential = {
  id: string;
  rawId: string;
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
  userHandle: string | null;
  prfResults?: {
    first: string; // base64-encoded PRF output
    second?: string; // optional second PRF output
  };
};

export type ProviderCreateCredentialExtensions = {
  prf?: ProviderPrfOutput;
};

/**
 * PRF extension output (base64 or base64url encoded).
 */
export type ProviderPrfOutput = {
  enabled?: boolean;
  results?: {
    first: string;
    second?: string;
  };
};

/**
 * Custom event detail types for communication between page and content script
 */
export type WebAuthnCreateEventDetail = {
  requestId: string;
  publicKey: {
    rp?: { id?: string; name?: string };
    user: {
      id: string; // base64 encoded
      name?: string;
      displayName?: string;
    };
    challenge: string; // base64 encoded
    pubKeyCredParams?: Array<{ type: string; alg: number }>;
    timeout?: number;
    excludeCredentials?: Array<{ type: string; id: string; transports?: string[] }>;
    authenticatorSelection?: {
      authenticatorAttachment?: AuthenticatorAttachment;
      requireResidentKey?: boolean;
      residentKey?: ResidentKeyRequirement;
      userVerification?: UserVerificationRequirement;
    };
    attestation?: AttestationConveyancePreference;
    extensions?: AuthenticationExtensionsClientInputs;
  };
  origin: string;
};

export type WebAuthnGetEventDetail = {
  requestId: string;
  publicKey: {
    challenge: string; // base64 encoded
    timeout?: number;
    rpId?: string;
    allowCredentials?: Array<{ type: string; id: string; transports?: string[] }>;
    userVerification?: UserVerificationRequirement;
    extensions?: {
      prf?: {
        eval?: {
          first: string; // base64 encoded salt
          second?: string; // optional base64 encoded salt
        };
      };
      [key: string]: unknown;
    };
  };
  origin: string;
  mediation?: CredentialMediationRequirement;
};

export type WebAuthnCreateResponseDetail = {
  requestId: string;
  credential?: ProviderCreateCredential;
  fallback?: boolean;
  cancelled?: boolean;
  error?: string;
};

export type WebAuthnGetResponseDetail = {
  requestId: string;
  credential?: ProviderGetCredential;
  fallback?: boolean;
  cancelled?: boolean;
  error?: string;
};

export type WebAuthnAvailabilityResponseDetail = {
  requestId: string;
  enabled: boolean;
};
