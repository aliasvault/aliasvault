import NativeVaultManager from '@/specs/NativeVaultManager';

import type { CachedPasswordUnlockMethod } from '@aliasvault/client/auth/UnlockMethodCache';
import type { UnlockKeyDerivationParams } from '@aliasvault/models/metadata';

/**
 * The master password's unlock method from the unlock methods the Rust sync engine caches natively, or null when none.
 */
export async function getCachedPasswordUnlockMethod(): Promise<CachedPasswordUnlockMethod | null> {
  const json = await NativeVaultManager.getPasswordUnlockMethod();
  return json ? JSON.parse(json) as CachedPasswordUnlockMethod : null;
}

/**
 * The derivation parameters as JSON for `resolveVaultKey` and `storePasswordUnlockMethod`.
 */
export function derivationParamsJson(params: UnlockKeyDerivationParams): string {
  const { salt, encryptionType, encryptionSettings } = params;
  return JSON.stringify({ salt, encryptionType, encryptionSettings });
}
