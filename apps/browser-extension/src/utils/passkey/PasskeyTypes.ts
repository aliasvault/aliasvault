import type { ItemTypeIconKey } from '@aliasvault/models/icons';

/**
 * Type definitions for the PasskeyAuthenticator
 */

/**
 * WebAuthn credential response types (for injection script compatibility)
 * All fields use base64url encoding per RFC 4648 §5 (URL-safe, no padding)
 */
export type PasskeyCreateCredentialResponse = {
  id: string;                    // base64url credential ID
  rawId: string;                 // base64url (same as id for compatibility)
  clientDataJSON: string;        // base64url encoded client data JSON
  attestationObject: string;     // base64url encoded attestation object (CBOR)
  authenticatorData: string;     // base64url encoded authenticator data
  publicKey: string;             // base64url encoded DER SubjectPublicKeyInfo
  publicKeyAlgorithm: number;    // COSE algorithm of the key
  extensions?: {
    prf?: {
      enabled: boolean;
      results?: {
        first: string;           // base64url encoded PRF output from registration
        second?: string;         // optional second PRF output
      };
    };
  };
};

export type PasskeyGetCredentialResponse = {
  id: string;                    // base64url credential ID
  rawId: string;                 // base64url (same as id for compatibility)
  clientDataJSON: string;        // base64url encoded client data JSON
  authenticatorData: string;     // base64url encoded authenticator data
  signature: string;             // base64url encoded DER signature
  userHandle: string | null;     // base64url encoded user ID (null if not provided during creation)
  prfResults?: {
    first: string;               // base64 encoded PRF output
    second?: string;             // optional second PRF output
  };
};

export type StoredPasskeyRecord = {
  rpId: string;
  credentialId: string;               // base64url identifier (string)
  publicKey: JsonWebKey;              // JWK (EC P-256 for ES256, or RSA for RS256)
  privateKey: JsonWebKey;             // JWK (EC P-256 for ES256, or RSA for RS256)
  userId?: string | null;             // standard base64 encoded user.id (used for userHandle in authentication)
  userName?: string;
  userDisplayName?: string;
  prfSecret?: string;                 // base64url encoded 32-byte PRF secret (optional, for hmac-secret extension support)
};

/**
 * Passkey popup response
 */
export type PasskeyPopupResponse = {
  requestId: string;
  credential?: PasskeyCreateCredentialResponse;
  fallback?: boolean;
  cancelled?: boolean;
};

/**
 * WebAuthn create request
 */
export type WebAuthnCreateRequest = {
  requestId: string;
  publicKey: unknown;
  origin: string;
};

/**
 * WebAuthn get request
 */
export type WebAuthnGetRequest = {
  requestId: string;
  publicKey: {
    allowCredentials?: Array<{ id: string }>;
  };
  origin: string;
};

/**
 * WebAuthn settings response
 */
export type WebAuthnSettingsResponse = {
  enabled: boolean;
};

/**
 * Display info for a passkey offered in the inline conditional-autofill dropdown.
 */
export type ConditionalPasskeyOption = {
  id: string;
  itemId: string;
  manifestId: string;
  serviceName: string;
  username: string;
  /** The item's logo as an image source, or null to show the type icon. */
  logoSrc: string | null;
  typeIcon: ItemTypeIconKey;
};

/**
 * Response for AUTOFILL_PASSKEY_GET_MATCHING: the passkeys available for an rpId.
 */
export type MatchingPasskeysResponse = {
  success: boolean;
  locked: boolean;
  passkeys: ConditionalPasskeyOption[];
};

/**
 * Response for AUTOFILL_PASSKEY_GET_ASSERTION: the signed assertion or an error.
 */
export type WebAuthnAssertionResponse = {
  success: boolean;
  credential?: PasskeyGetCredentialResponse;
  error?: string;
};

/**
 * Pending passkey request data for create operation
 */
export type PendingPasskeyCreateRequest = {
  type: 'create';
  requestId: string;
  origin: string;
  publicKey: WebAuthnCreationPayload;
};

/**
 * Pending passkey request data for get/authenticate operation
 */
export type PendingPasskeyGetRequest = {
  type: 'get';
  requestId: string;
  origin: string;
  publicKey: WebAuthnPublicKeyGetPayload;
  passkeys: Array<{
    id: string;
    displayName: string;
  }>;
};

export type WebAuthnPublicKeyGetPayload = {
  challenge: string; // Base64URL-encoded challenge
  timeout?: number;
  rpId?: string;
  allowCredentials?: {
    id: string; // Base64URL-encoded credential ID
    type: "public-key";
    transports?: string[];
  }[];
  userVerification?: "required" | "preferred" | "discouraged";
  hints?: string[];
  extensions?: {
    prf?: {
      eval?: {
        first: ArrayBuffer | Uint8Array; // Salt for PRF evaluation
        second?: ArrayBuffer | Uint8Array; // Optional second salt
      };
    };
    [key: string]: unknown;
  };
};

/**
 * Union type for all pending passkey requests
 */
export type PendingPasskeyRequest = PendingPasskeyCreateRequest | PendingPasskeyGetRequest;

export type CreateRequest = {
  origin: string;                     // e.g. "https://example.com"
  requestId?: string;                 // optional correlation id (if you need it)
  publicKey: {
    rp?: { id?: string; name?: string };
    user?: { id?: ArrayBuffer | Uint8Array | string; name?: string; displayName?: string };
    challenge: ArrayBuffer | Uint8Array | string;
    pubKeyCredParams?: Array<{ type: 'public-key'; alg: number }>;
    attestation?: 'none' | 'indirect' | 'direct' | 'enterprise';
    authenticatorSelection?: {
      userVerification?: 'required' | 'preferred' | 'discouraged';
      requireResidentKey?: boolean;
      residentKey?: 'required' | 'preferred' | 'discouraged';
      authenticatorAttachment?: 'platform' | 'cross-platform';
    };
  };
};

export type GetRequest = {
  origin: string;
  requestId?: string;
  publicKey: WebAuthnPublicKeyGetPayload
};

export type WebAuthnCreationPayload = {
  rp: {
    name: string;
    id: string;
  };
  user: {
    id: string; // Base64URL-encoded user ID
    name: string;
    displayName: string;
  };
  challenge: string; // Base64URL-encoded challenge
  pubKeyCredParams: {
    type: "public-key";
    alg: number; // COSE algorithm identifier
  }[];
  timeout: number;
  excludeCredentials: {
    id: string; // Base64URL-encoded credential ID
    type: "public-key";
    transports: string[];
  }[];
  authenticatorSelection: {
    residentKey: "discouraged" | "preferred" | "required";
    requireResidentKey: boolean;
    userVerification: "required" | "preferred" | "discouraged";
  };
  attestation: "none" | "indirect" | "direct" | "enterprise";
  hints: string[];
  extensions?: {
    credProps?: boolean;
    prf?: {
      eval?: {
        first: string; // Base64URL-encoded salt for PRF evaluation during registration
        second?: string; // Optional second salt
      };
    };
    [key: string]: unknown;
  };
};