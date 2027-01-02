/**
 * Handles the passkey requests of a page: the create and sign-in windows, and the passkeys for the inline dropdown.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
import { getItemTypeIcon } from '@aliasvault/client/items/ItemTypeRegistry';
import { extractDomain } from '@aliasvault/client/rust/RustCore';

import { getVaultLockedDismissUntil } from '@/entrypoints/background/ContentSettingsHandler';
import { createVaultSqliteClient, handleGetEncryptionKey, handleRecordItemUsage, itemLogoSrc } from '@/entrypoints/background/VaultMessageHandler';
import { WindowPrompt } from '@/entrypoints/background/WindowPrompt';

import { logFailure } from '@/utils/Diagnostics';
import { LocalPreferencesService } from '@/utils/LocalPreferencesService';
import { buildPasskeyAssertion } from '@/utils/passkey/PasskeyAssertionService';
import { PasskeyHelper } from '@/utils/passkey/PasskeyHelper';
import type {
  PasskeyPopupResponse,
  WebAuthnCreateRequest,
  WebAuthnGetRequest,
  PendingPasskeyRequest,
  PendingPasskeyCreateRequest,
  PendingPasskeyGetRequest,
  WebAuthnSettingsResponse,
  WebAuthnCreationPayload,
  WebAuthnPublicKeyGetPayload,
  ConditionalPasskeyOption,
  MatchingPasskeysResponse,
  WebAuthnAssertionResponse
} from '@/utils/passkey/PasskeyTypes';

/** A passkey request as the window keeps it; the request id is added when the window reads it. */
type PasskeyPromptDetails = Omit<PendingPasskeyCreateRequest, 'requestId'> | Omit<PendingPasskeyGetRequest, 'requestId'>;

/** What the page gets back from the passkey window. */
type PasskeyPromptAnswer = Omit<PasskeyPopupResponse, 'requestId'>;

const createPrompt = new WindowPrompt<PasskeyPromptDetails, PasskeyPromptAnswer>('/autofill/passkey-create', { cancelled: true });
const getPrompt = new WindowPrompt<PasskeyPromptDetails, PasskeyPromptAnswer>('/autofill/passkey-authenticate', { cancelled: true });

/** Page requests that were aborted before their window opened, as a request is validated first. */
const abortedRequests = new Set<string>();

/**
 * Handle WebAuthn settings request
 */
export async function handleGetWebAuthnSettings(data: any): Promise<WebAuthnSettingsResponse> {
  // Check if passkey provider is enabled in settings (default to true if not set)
  const globalEnabled = await LocalPreferencesService.getPasskeyProviderEnabled();
  if (!globalEnabled) {
    return { enabled: false };
  }

  // If URL is provided, check if it's disabled for that site
  const { url } = data || {};
  if (url) {
    // Extract domain for matching
    const domain = await extractDomain(url);

    // Check disabled sites
    const disabledSites = await LocalPreferencesService.getPasskeyDisabledSites();
    if (disabledSites.includes(domain)) {
      return { enabled: false };
    }
  }

  return { enabled: true };
}

/**
 * Whether the vault is locked and the user chose to skip the locked prompt for now.
 */
async function isLockedPromptDismissed(): Promise<boolean> {
  return Date.now() < await LocalPreferencesService.getPasskeyLockedDismissUntil() && !await handleGetEncryptionKey();
}

/**
 * Hand passkey requests to the browser until the user logs in, for at most 7 days.
 */
export async function handleDismissPasskeyLockedPopup(): Promise<void> {
  await LocalPreferencesService.setPasskeyLockedDismissUntil(await getVaultLockedDismissUntil());
}

/**
 * Ask the user in an extension window to create a passkey for the page.
 */
export async function handleWebAuthnCreate(data: any, tabId: number | undefined): Promise<PasskeyPromptAnswer> {
  if (await isLockedPromptDismissed()) {
    return { fallback: true };
  }

  const { requestId, publicKey, origin } = data as WebAuthnCreateRequest;
  if (abortedRequests.delete(`${tabId}:${requestId}`)) {
    return { cancelled: true };
  }

  return createPrompt.ask({ type: 'create', origin, publicKey: publicKey as WebAuthnCreationPayload }, tabId);
}

/**
 * Ask the user in an extension window to sign in to the page with a passkey; the window reads the passkeys from the vault itself.
 */
export async function handleWebAuthnGet(data: any, tabId: number | undefined): Promise<PasskeyPromptAnswer> {
  if (await isLockedPromptDismissed()) {
    return { fallback: true };
  }

  const { requestId, publicKey, origin } = data as WebAuthnGetRequest;
  if (abortedRequests.delete(`${tabId}:${requestId}`)) {
    return { cancelled: true };
  }

  return getPrompt.ask({ type: 'get', origin, publicKey: publicKey as WebAuthnPublicKeyGetPayload, passkeys: [] }, tabId);
}

/**
 * Close the passkey window of a tab whose page aborted its request, or keep it from opening.
 */
export async function handleAbortWebAuthn(data: { requestId: string }, tabId: number | undefined): Promise<void> {
  const closedCreate = await createPrompt.cancelForTab(tabId);
  const closedGet = await getPrompt.cancelForTab(tabId);
  if (!closedCreate && !closedGet) {
    abortedRequests.add(`${tabId}:${data.requestId}`);
  }
}

/**
 * Get the passkeys stored for a relying party, for the inline conditional-autofill dropdown.
 */
export async function handleGetMatchingPasskeys(
  data: { rpId: string; allowCredentialIds?: string[] }
): Promise<MatchingPasskeysResponse> {
  const { rpId, allowCredentialIds } = data;

  // If the vault is locked we cannot read passkeys; tell the caller so it can fall back.
  const encryptionKey = await handleGetEncryptionKey();
  if (!encryptionKey) {
    return { success: true, locked: true, passkeys: [] };
  }

  try {
    const sqliteClient = await createVaultSqliteClient();
    // If the RP restricts to specific credentials, keep only those we actually hold.
    const passkeys = PasskeyHelper.filterByAllowCredentials(sqliteClient.passkeys.getByRpId(rpId), allowCredentialIds);

    const options: ConditionalPasskeyOption[] = passkeys.map((pk) => {
      const item = sqliteClient.items.getById({ Id: pk.ItemId, ManifestId: pk.ManifestId });
      return {
        id: pk.Id,
        itemId: pk.ItemId,
        manifestId: pk.ManifestId,
        serviceName: pk.ServiceName ?? pk.DisplayName,
        username: pk.Username ?? '',
        logoSrc: item ? itemLogoSrc(item) : null,
        typeIcon: item ? getItemTypeIcon(item) : 'placeholder'
      };
    });

    return { success: true, locked: false, passkeys: options };
  } catch (error) {
    logFailure('Error getting matching passkeys', error);
    return { success: false, locked: false, passkeys: [] };
  }
}

/**
 * Build a WebAuthn assertion for a passkey the user picked in the inline dropdown.
 */
export async function handleWebAuthnGetAssertion(
  data: { passkeyId: string; manifestId: string; origin: string; publicKey: WebAuthnPublicKeyGetPayload }
): Promise<WebAuthnAssertionResponse> {
  const { passkeyId, manifestId, origin, publicKey } = data;

  try {
    const sqliteClient = await createVaultSqliteClient();
    const credential = await buildPasskeyAssertion(sqliteClient, { origin, publicKey }, passkeyId, manifestId);

    // Signing an assertion is a use of the item the passkey belongs to.
    const itemId = sqliteClient.passkeys.getById(passkeyId, manifestId)?.ItemId;
    if (itemId) {
      void handleRecordItemUsage({ itemId, manifestId, action: 'passkey' });
    }

    return { success: true, credential };
  } catch (error) {
    logFailure('Error building passkey assertion', error);
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

/**
 * Take the answer from a passkey window and close it: the credential, a fallback to the browser, or a cancel.
 */
export async function handlePasskeyPopupResponse(data: any): Promise<{ success: boolean }> {
  const { requestId, credential, fallback, cancelled } = data as PasskeyPopupResponse;
  let answer: PasskeyPromptAnswer = { cancelled: true };
  if (!cancelled && fallback) {
    answer = { fallback: true };
  } else if (!cancelled && credential) {
    answer = { credential };
  }

  return { success: await createPrompt.settle(requestId, answer) || await getPrompt.settle(requestId, answer) };
}

/**
 * The request a passkey window shows, or null for an unknown or answered request.
 */
export async function handleGetRequestData(data: any): Promise<PendingPasskeyRequest | null> {
  const { requestId } = data as { requestId: string };
  const details = createPrompt.getDetails(requestId) ?? getPrompt.getDetails(requestId);
  return details ? { ...details, requestId } : null;
}
