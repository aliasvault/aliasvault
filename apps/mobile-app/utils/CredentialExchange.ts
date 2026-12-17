import NativeVaultManager from '@/specs/NativeVaultManager';

/**
 * What the exporter counted.
 */
export type CredentialExchangeExportCounts = {
  itemCount: number;
  passkeyCount: number;
  totpCount: number;
  /** The exported items per item type; together they make up `itemCount`. */
  itemTypeCounts: { itemType: string; count: number }[];
};

/**
 * Whether this app can transfer credentials with another app: iOS 26+, and Android except the F-Droid build.
 */
export const isCredentialExchangeAvailable = NativeVaultManager.credentialExchangeIsAvailable();

/**
 * The deep link to the import screen when another app's export cold-started the app (iOS), else null.
 */
export async function pendingImportDeepLink(): Promise<string | null> {
  if (!isCredentialExchangeAvailable) {
    return null;
  }
  try {
    return (await NativeVaultManager.credentialExchangeHasPendingImport()) ? 'aliasvault://open/credential-exchange-import' : null;
  } catch {
    return null;
  }
}
