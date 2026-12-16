import { TurboModuleRegistry } from 'react-native';

import type { TurboModule } from 'react-native';

// eslint-disable-next-line @typescript-eslint/naming-convention
export interface Spec extends TurboModule {
  // WebAPI configuration and token management
  setApiUrl(url: string): Promise<void>;
  getApiUrl(): Promise<string>;
  setClientUrl(url: string): Promise<void>;
  getClientUrl(): Promise<string>;
  setAuthTokens(accessToken: string, refreshToken: string): Promise<void>;
  getAccessToken(): Promise<string | null>;
  clearAuthTokens(): Promise<void>;
  revokeTokens(): Promise<void>;
  setCustomProxyHeaders(headersJson: string): Promise<void>;
  getCustomProxyHeaders(): Promise<string>;

  // WebAPI request execution against the v2 API base URL.
  executeWebApiRequest(method: string, endpoint: string, body: string | null, headers: string, requiresAuth: boolean): Promise<string>;

  // Vault state management
  isVaultUnlocked(): Promise<boolean>;
  getVaultMetadata(): Promise<string>;
  unlockVault(): Promise<boolean>;
  clearSession(): Promise<void>;  // Clears everything including vault data, keeps the username for the login prefill
  clearVault(): Promise<void>;    // Clears everything including vault data

  // Rust core dispatch. The client core's Rust binding routes every call through here: `name` is the uniffi
  // function name in camelCase, `argsJson` a JSON array of its positional arguments (bytes as base64), and the
  // result is JSON text. Swift/Kotlin hold one case per function and no logic; see platform/NativeRustCore.ts.
  rustCall(name: string, argsJson: string): Promise<string>;

  // Vault sync.
  syncVaultWithServer(): Promise<{ success: boolean; action: 'uploaded' | 'downloaded' | 'merged' | 'already_in_sync' | 'error'; newRevision: number; wasOffline: boolean; error: string | null; errorMessage: string | null; sqliteBlobUpgradeRequired: boolean; manifestMigrationRequired: boolean }>;
  
  getVaultMigrationStatus(): Promise<string>;
  migrateVaultManifest(): Promise<{ success: boolean; pushed: boolean; error: string | null; errorMessage: string | null }>;

  // A sharing operation of the sync engine.
  runSharingOperation(operation: string, paramsJson: string): Promise<{ success: boolean; apiErrorCode: string | null; vaultUpgradeRequired: boolean; error: string | null; errorMessage: string | null; manifestId: string | null; username: string | null; alreadyMember: boolean }>;

  // Quick check if sync is needed
  checkSyncStatus(): Promise<{ success: boolean; hasNewerVault: boolean; hasDirtyChanges: boolean; isOffline: boolean; requiresLogout: boolean; errorCode: string | null }>;

  // Logs of the recent sync engine runs, for the developer tools.
  getVaultSyncLogs(): Promise<string>;

  // Sync state management
  getSyncState(): Promise<{isDirty: boolean; dirtyScopes: string[]; mutationSequence: number; serverRevision: number; isSyncing: boolean}>;
  markVaultClean(mutationSeqAtStart: number, newServerRevision: number): Promise<boolean>;

  // Vault SQL operations. executeQuery returns BLOB columns as base64 behind an "av-blob-base64:" prefix.
  executeQuery(query: string, params: (string | number | null)[]): Promise<string[]>;
  executeUpdate(query: string, params:(string | number | null)[]): Promise<number>;
  executeRaw(query: string): Promise<void>;
  beginTransaction(): Promise<void>;
  commitTransaction(scope: string): Promise<void>;
  rollbackTransaction(): Promise<void>;
  persistAndMarkDirty(scope: string): Promise<void>;

  // Cryptography operations
  deriveKeyFromPassword(password: string, salt: string, encryptionType: string, encryptionSettings: string): Promise<string>;

  // Database/encryption key operations
  storeMetadata(metadata: string): Promise<void>;
  setAuthMethods(authMethods: string[]): Promise<void>;
  openSessionWithUnlockKey(unlockKeyBase64: string, persistToKeychain: boolean): Promise<void>;
  clearEncryptionKeyFromMemory(): Promise<void>;
  getPasswordUnlockMethod(): Promise<string | null>;
  getAccountKeyChain(): Promise<string | null>;
  resolveVaultKey(unlockKeyBase64: string, unlockKeyDerivationParams: string | null): Promise<void>;
  storePasswordUnlockMethod(encryptedAccountKey: string, unlockKeyDerivationParams: string): Promise<void>;
  getPersonalManifestId(): Promise<string | null>;
  decryptManifestInvitationName(encryptedName: string, manifestId: string): Promise<string | null>;
  getSigningKeyFingerprint(): Promise<string | null>;
  hasEncryptedDatabase(): Promise<boolean>;

  // Auto-lock settings
  setAutoLockTimeout(timeout: number): Promise<void>;
  getAutoLockTimeout(): Promise<number>;
  getAuthMethods(): Promise<string[]>;
  openAutofillSettingsPage(): Promise<void>;
  getAutofillShowSearchText(): Promise<boolean>;
  setAutofillShowSearchText(showSearchText: boolean): Promise<void>;
  getAutofillCopyTotpOnFill(): Promise<boolean>;
  setAutofillCopyTotpOnFill(enabled: boolean): Promise<void>;
  getAutofillTrustedApps(): Promise<string>; // Android only
  removeAutofillTrustedApp(packageName: string): Promise<void>; // Android only

  // Screen capture protection
  getScreenCaptureProtection(): Promise<boolean>;
  setScreenCaptureProtection(enabled: boolean): Promise<void>;
  getBlockScreenshots(): Promise<boolean>; // Android only
  setBlockScreenshots(enabled: boolean): Promise<void>; // Android only

  // Device capabilities
  isFoldable(): Promise<boolean>; // Gates foldable and tablet UI options such as the two-column layout

  // Clipboard management
  copyToClipboardWithExpiration(text: string, expirationSeconds: number, localOnly: boolean): Promise<void>;

  // Battery optimization management (Android only)
  isIgnoringBatteryOptimizations(): Promise<boolean>;
  requestIgnoreBatteryOptimizations(): Promise<string>;

  // Item usage statistics
  recordItemCopy(itemId: string, manifestId: string): Promise<void>;

  // Credential identity management
  registerCredentialIdentities(): Promise<void>;
  removeCredentialIdentities(): Promise<void>;

  // Credential exchange (FIDO CXF): same-device transfer with other password managers through AuthenticationServices.
  // Only supported on iOS currently. Android implementation stubs throw NOT_IMPLEMENTED.
  // Whether another app's export opened the app and its import token has not been taken yet.
  credentialExchangeHasPendingImport(): Promise<boolean>;
  // Retrieve import token another app's export launched the app with, or null.
  credentialExchangeTakeImportToken(): Promise<string | null>;
  // Receive the items of that export as a CXF document (JSON text).
  credentialExchangeImport(token: string): Promise<string>;
  // What an export would hold: the personal manifest's active items, as the Rust exporter counts them.
  credentialExchangeExportSummary(): Promise<{ itemCount: number; passkeyCount: number; totpCount: number; itemTypeCounts: { itemType: string; count: number }[] }>;
  // Hand those items to another app: shows the system destination picker, then transfers. Resolves with the same counts.
  credentialExchangeExport(): Promise<{ itemCount: number; passkeyCount: number; totpCount: number; itemTypeCounts: { itemType: string; count: number }[] }>;

  // Username management
  setUsername(username: string): Promise<void>;
  getUsername(): Promise<string | null>;
  clearUsername(): Promise<void>;

  // Offline mode management
  setOfflineMode(isOffline: boolean): Promise<void>;
  getOfflineMode(): Promise<boolean>;

  // Hold vault syncing while an operation runs that a sync must not race (e.g. a password change); null releases it.
  setVaultSyncHold(reason: string | null): Promise<void>;

  // Server version management
  getServerVersion(): Promise<string | null>;

  // The capabilities the server resolved for this account as a JSON object, or null when no sync stored any yet.
  getCapabilities(): Promise<string | null>;

  // PIN unlock methods
  isPinEnabled(): Promise<boolean>;
  isKeystoreAvailable(): Promise<boolean>;

  // Whether the device has biometrics that can protect the vault key. On Android the key
  // requires Class 3 (strong) biometrics, so devices with only Class 2 (weak) biometrics
  // such as camera-based face unlock return false here.
  isBiometricsAvailableOnDevice(): Promise<boolean>;

  // Biometric unlock validation - checks if biometric unlock is actually available
  // Returns true only if device supports biometrics AND the encryption key is valid
  // Returns false if key has been invalidated (e.g., biometric enrollment changed)
  isBiometricUnlockAvailable(): Promise<boolean>;

  removeAndDisablePin(): Promise<void>;
  showPinUnlock(): Promise<void>;
  showPinSetup(): Promise<void>;

  // Password unlock method. Shows native password unlock screen.
  // Returns true if successful, null if cancelled.
  // If title/subtitle are null/empty, defaults to "Unlock Vault" context.
  // If buttonText is null/empty, defaults to "Unlock".
  showPasswordUnlock(title: string | null, subtitle: string | null, buttonText: string | null): Promise<boolean | null>;
  // Same screen, but returns the unlock key (base64) for answering an SRP challenge, null if cancelled. Use only when the key is needed.
  showPasswordUnlockForKey(title: string | null, subtitle: string | null, buttonText: string | null): Promise<string | null>;

  // Mobile login methods
  encryptAccountKeyForMobileLogin(publicKeyJWK: string): Promise<string>;

  // Re-authentication methods
  // Authenticate user with biometric or PIN. If title/subtitle are null/empty, defaults to "Unlock Vault" context.
  // allowedMethods: Optional array of allowed methods ('biometric', 'pin', 'password'). If null/empty, all enabled methods are allowed.
  // buttonText: Optional custom text for the unlock/confirm button. If null/empty, defaults to "Unlock".
  // recentUnlockGraceSeconds: If > 0, skip the prompt when a successful biometric or PIN unlock happened within this many seconds ago. Pass 0 to always prompt.
  authenticateUser(title: string | null, subtitle: string | null, allowedMethods: string[] | null, buttonText: string | null, recentUnlockGraceSeconds: number): Promise<boolean>;

  // QR code scanner
  // Scan a QR code and return the scanned data. Returns null if cancelled or failed.
  // If prefixes is provided, only QR codes starting with one of these prefixes will be accepted.
  // Scanner will keep scanning until a matching code is found or user cancels.
  // statusText is the message to display on the scanner screen (defaults to "Scan QR code" if null/empty).
  scanQRCode(prefixes: string[] | null, statusText: string | null): Promise<string | null>;

  // App store review prompt
  // Whether this platform can ask for a store review. Android is not implemented yet.
  isAppReviewAvailable(): Promise<boolean>;
  // Ask the OS to show its native review prompt.
  requestAppReview(): Promise<boolean>;
  // The install date as a unix timestamp in milliseconds, or 0 when it cannot be determined.
  getAppInstallDate(): Promise<number>;

  // The OS names of the country codes in a language (such as 'nl' or 'pt-BR').
  getCountryNames(codes: string[], language: string): Promise<string[]>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('NativeVaultManager');
