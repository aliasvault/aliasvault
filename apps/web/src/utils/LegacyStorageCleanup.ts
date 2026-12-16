import { matchAvailableLanguage } from '@aliasvault/i18n/languages';

import { LANGUAGE_CODES } from '@/i18n/config';
import { getLocalPreference, removeLocalPreference, setLocalPreference } from '@/utils/LocalPreferences';
import { LocalPreferenceKeys } from '@/utils/StorageKeys';

/**
 * localStorage keys no current client reads, grouped by the client version that wrote them.
 */
const LEGACY_ONLY_KEYS = [
  // Blazor client tokens and test string, unused since 0.31.0.
  'token',
  'refreshToken',
  'encryptionTestString',
  // Blazor client passkey quick unlock (0.17.0 to 0.30.x), unused since 0.31.0.
  'webAuthnEnabled',
  'webAuthnCredentialId',
  'webAuthnSalt',
  'webAuthnEncryptedEncryptionKey',
  'webAuthnCredentialDerivedKey',
  // Blazor client language, unused since 0.31.0; cleanUpLegacyStorage reads it once to keep the chosen language.
  'blazorCulture',
  // Web app passkey quick unlock (0.31.0 to 0.32.x), unused since 0.33.0; passkeys are now server-stored unlock methods.
  'webAuthnUnlockEnabled',
  'webAuthnUnlockCredentialId',
  'webAuthnUnlockSalt',
  'webAuthnEncryptedAccountKey',
];

/**
 * The value of a key the previous client stored JSON-encoded ('"nl"'), or null when it is not a JSON string.
 */
function jsonStringValue(raw: string | null): string | null {
  if (raw === null || !raw.startsWith('"')) {
    return null;
  }
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'string' ? value : null;
  } catch {
    return null;
  }
}

/**
 * Remove what the previous web client left in localStorage on this origin, keeping the language it had chosen.
 * Safe to run on every start.
 * TODO: this file and its callers can be removed some time after 0.33.0 has been released, together with public/service-worker.js.
 */
export function cleanUpLegacyStorage(): void {
  /*
   * The previous client updated blazorCulture on every language change but its JSON-encoded AppLanguage only before
   * login, so blazorCulture is the more recent of the two.
   */
  const storedLanguage = getLocalPreference(LocalPreferenceKeys.APP_LANGUAGE);
  const legacyLanguage = matchAvailableLanguage(getLocalPreference('blazorCulture') ?? jsonStringValue(storedLanguage), LANGUAGE_CODES);
  if (legacyLanguage !== null) {
    setLocalPreference(LocalPreferenceKeys.APP_LANGUAGE, legacyLanguage);
  } else if (jsonStringValue(storedLanguage) !== null) {
    removeLocalPreference(LocalPreferenceKeys.APP_LANGUAGE);
  }

  // The previous client stored the return URL JSON-encoded too, which this app would navigate to as a path.
  if (jsonStringValue(getLocalPreference(LocalPreferenceKeys.RETURN_URL)) !== null) {
    removeLocalPreference(LocalPreferenceKeys.RETURN_URL);
  }

  LEGACY_ONLY_KEYS.forEach(removeLocalPreference);
}
