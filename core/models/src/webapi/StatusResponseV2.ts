/**
 * The latest revision of a single logical manifest.
 */
export type ManifestRevision = {
  manifestId: string;
  revision: number;
  /** The name of a shared manifest, encrypted with the manifest's own key (base64). */
  encryptedName?: string | null;
  /** The generation of the manifest's VEK its content is encrypted with. */
  keyVersion?: number;
}

/**
 * The latest revision of a single data bucket, addressed by the manifest that owns it and its category.
 */
export type BucketRevision = {
  manifestId: string;
  category: string;
  revision: number;
}

/**
 * The email domains a server serves; hidden private domains are also in the private list.
 */
export type EmailDomains = {
  privateEmailDomainList: string[];
  hiddenPrivateEmailDomainList: string[];
  publicEmailDomainList: string[];
}

/**
 * Response of GET /v2/Status/public: the server settings a logged out client needs for its login page.
 */
export type PublicStatusResponse = {
  passkeysAvailable: boolean;
  publicRegistrationEnabled: boolean;
}

/**
 * Status response type (v2).
 */
export type StatusResponseV2 = {
  clientVersionSupported: boolean;
  serverVersion: string;
  srpSalt: string;
  personalManifestId: string | null;
  manifestRevisions: ManifestRevision[];
  bucketRevisions?: BucketRevision[];
  unlockMethodsRevision?: string;
  manifestInvitationsRevision?: string;
  capabilities?: Record<string, string>;
  emailDomains?: EmailDomains;
}
