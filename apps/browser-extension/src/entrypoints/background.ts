/**
 * Background script entry point - handles messages from the content script
 */

import '@/platform/ClientServices';

import { broadcastVaultUnlocked, handleAwaitPendingAuth, handleLoginWithMobile, handleLoginWithPassword, handleLoginWithTwoFactor, handleUnlockWithPassword, handleUnlockWithPin } from '@/entrypoints/background/AuthHandler';
import { clearApprovedCardFill, handleGetApprovedCardFill, handleGetCardFillPrompt, handleRequestCardFill, handleResolveCardFillPrompt } from '@/entrypoints/background/AutofillCardHandler';
import { handleGetIdentityFill, handleGetIdentityItems, handleHasIdentityItems } from '@/entrypoints/background/AutofillIdentityHandler';
import { handleGenerateTotpCode, handleGetAutofillCredential, handleGetFilteredItems, handleGetItemsWithTotp, handleGetSearchItems, handleGetTotpCodes, handleSearchItemsWithTotp, type AutofillSender } from '@/entrypoints/background/AutofillLoginHandler';
import { handleAbortWebAuthn, handleGetWebAuthnSettings, handleWebAuthnCreate, handleWebAuthnGet, handlePasskeyPopupResponse, handleGetRequestData, handleDismissPasskeyLockedPopup, handleGetMatchingPasskeys, handleWebAuthnGetAssertion } from '@/entrypoints/background/AutofillPasskeyHandler';
import { handleGetAutofillSafetyCheck, handleResolveAutofillSafetyCheck } from '@/entrypoints/background/AutofillSafetyCheckHandler';
import { handleResetAutoLockTimer, handlePopupHeartbeat, handleSetAutoLockTimeout, initializeAutoLockAlarm, handleAutoLockAlarm } from '@/entrypoints/background/AutolockTimeoutHandler';
import { handleClipboardCopied, handleSetClipboardClearTimeout, handleGetClipboardCountdownState } from '@/entrypoints/background/ClipboardClearHandler';
import { handleDisableAutofillForSite, handleDismissVaultLockedPopup, handleGetContentSettings, handleGetLanguage, restrictContentScriptStorage } from '@/entrypoints/background/ContentSettingsHandler';
import { setupContextMenus } from '@/entrypoints/background/ContextMenu';
import type { FrameSender } from '@/entrypoints/background/FrameSender';
import { handleDismissPendingLogin, handleGetPendingLoginPrompt, handleReportLoginFormState, handleSavePendingLogin, handleStageLoginCapture, type LoginCaptureSender } from '@/entrypoints/background/LoginCaptureHandler';
import { handleOpenPopup, handlePopupWithItem, handleOpenPopupCreateCredential, handleToggleContextMenu } from '@/entrypoints/background/PopupMessageHandler';
import { clearPendingLogin } from '@/entrypoints/background/SavePromptStateHandler';
import { handleSharingAcceptInvitation, handleSharingGetOverview, handleSharingInvite, handleSharingLookupFingerprint, handleSharingMoveToPersonalFolder, handleSharingShareFolder, handleSharingUpdateManifestDetails } from '@/entrypoints/background/SharingHandler';
import { handleGetTwoFactorPrompt, handleClearTwoFactorState } from '@/entrypoints/background/TwoFactorStateHandler';
import { handleCheckAuthStatus, handleClearPersistedFormValues, handleClearSession, handleClearVaultData, handleLockVault, handleGetLocalManifestMetadata, handleGetEncryptionKey, handleGetUnlockKeyDerivationParams, handleGetPersistedFormValues, handleGetMigrationStatus, handlePersistFormValues, handleStoreAccountKey, handleStoreUnlockKeyDerivationParams, handleStoreEncryptedVaultChunk, handleGetSyncState, handleMigrateManifest, handleSyncVault, handleRecordItemUsage, handleTransferEmailClaim } from '@/entrypoints/background/VaultMessageHandler';
import { getCurrentAutofillFrameUrl } from '@/entrypoints/contentScript/AutofillFrameUrl';

import { logFailure } from '@/utils/Diagnostics';
import { LocalPreferencesService } from '@/utils/LocalPreferencesService';
import { onMessage, sendMessage } from "@/utils/messaging/ExtensionMessaging";
import type { IExtensionMessageProtocol } from "@/utils/messaging/ExtensionMessaging";
import type { MatchingPasskeysResponse, WebAuthnAssertionResponse, WebAuthnPublicKeyGetPayload } from '@/utils/passkey/PasskeyTypes';
import { isRpIdAllowedForCaller } from '@/utils/passkey/RelyingPartyValidation';
import { getWebAuthnRequestRpId, validateWebAuthnRequest } from '@/utils/passkey/WebAuthnRequestValidation';
import type { WebAuthnBridgeRequest } from '@/utils/passkey/WebAuthnRequestValidation';

import { runStartupMigrations } from '@/migrations';

import type { ExtensionMessage, GetReturnType, MaybePromise, Message } from '@webext-core/messaging';

import { defineBackground, browser } from '#imports';

type WebAuthnMessageSender = {
  origin?: string;
  url?: string;
  tab?: {
    id?: number;
    url?: string;
  };
};

type TrustedWebAuthnSenderContext = {
  origin: string;
  host: string;
};

/**
 * Resolve a trusted origin and host context from the message sender, returning null when the
 * sender is not a secure (https or localhost) web origin.
 */
function getTrustedWebAuthnSenderContext(sender: WebAuthnMessageSender): TrustedWebAuthnSenderContext | null {
  const senderOrigin = typeof sender.origin === 'string' && sender.origin !== 'null'
    ? sender.origin
    : undefined;
  const senderUrl = senderOrigin ?? sender.url ?? sender.tab?.url;

  if (!senderUrl) {
    return null;
  }

  try {
    const url = new URL(senderUrl);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === 'localhost')) {
      return null;
    }

    return {
      origin: url.origin,
      host: url.hostname,
    };
  } catch {
    return null;
  }
}

/**
 * Resolve a trusted sender context and run a per-message validation check before invoking the
 * handler. Returns `onInvalid` when the sender is not a trusted web origin or validation fails,
 * so each WebAuthn message keeps its own validation rule and fallback shape while sharing the
 * trust resolution and guard plumbing.
 */
async function withTrustedWebAuthnSender<T, U>(
  sender: WebAuthnMessageSender,
  validate: (context: TrustedWebAuthnSenderContext) => MaybePromise<boolean>,
  handle: (context: TrustedWebAuthnSenderContext) => T,
  onInvalid: U
): Promise<Awaited<T> | U> {
  const senderContext = getTrustedWebAuthnSenderContext(sender);
  if (!senderContext || !(await validate(senderContext))) {
    return onInvalid;
  }

  return await handle(senderContext);
}

/**
 * Validate a WebAuthn request and check that the sender may use the RP ID it names.
 */
async function isValidWebAuthnRequest(type: 'create' | 'get', request: WebAuthnBridgeRequest, context: TrustedWebAuthnSenderContext): Promise<boolean> {
  if (!validateWebAuthnRequest(type, request, context.origin)) {
    return false;
  }

  const rpId = getWebAuthnRequestRpId(type, request);
  return rpId === undefined || (typeof rpId === 'string' && await isRpIdAllowedForCaller(rpId, context.origin, context.host));
}

/**
 * True when the message comes from one of the extension's own pages (popup, expanded tab, passkey window),
 * false for content scripts running inside web pages. Sensitive operations must never be serviceable from a content-script context.
 */
function isTrustedExtensionSender(sender: WebAuthnMessageSender): boolean {
  const senderOrigin = typeof sender.origin === 'string' && sender.origin !== 'null' ? sender.origin : undefined;
  const senderUrl = senderOrigin ?? sender.url ?? sender.tab?.url;
  if (!senderUrl) {
    return false;
  }

  try {
    return new URL(senderUrl).origin === new URL(browser.runtime.getURL('')).origin;
  } catch {
    return false;
  }
}

/**
 * Register a handler that only the extension's own pages may call; a message from a content script is rejected.
 */
function onExtensionPageMessage<TType extends keyof IExtensionMessageProtocol>(
  type: TType,
  handler: (message: Message<IExtensionMessageProtocol, TType> & ExtensionMessage) => MaybePromise<GetReturnType<IExtensionMessageProtocol[TType]>>
): void {
  onMessage(type, (message) => {
    if (!isTrustedExtensionSender(message.sender)) {
      throw new Error(`${type} is only available to extension pages`);
    }
    return handler(message);
  });
}

/**
 * Resolve the tab and frame URL of a content-script message from the browser-supplied sender.
 */
function getAutofillSender(sender: { url?: string; frameId?: number; tab?: { id?: number; url?: string } }): AutofillSender {
  const url = sender.url ?? (sender.frameId === 0 ? sender.tab?.url : undefined);
  let pageUrl: string | null = null;
  try {
    pageUrl = url ? getCurrentAutofillFrameUrl(new URL(url)) : null;
  } catch {
    pageUrl = null;
  }
  return { tabId: sender.tab?.id, pageUrl };
}

/**
 * Tab, frame and URLs of a card or identity fill message, from the browser-supplied sender.
 */
function getFrameSender(sender: { url?: string; frameId?: number; tab?: { id?: number; url?: string } }): FrameSender {
  return { tabId: sender.tab?.id, frameId: sender.frameId ?? 0, frameUrl: getAutofillSender(sender).pageUrl, tabUrl: sender.tab?.url ?? null };
}

/**
 * Host of the content-script frame that sent a message, from the browser-supplied sender.
 */
function getSenderHostname(sender: { url?: string; frameId?: number; tab?: { id?: number; url?: string } }): string | null {
  const { pageUrl } = getAutofillSender(sender);
  try {
    return pageUrl ? new URL(pageUrl).hostname || null : null;
  } catch {
    return null;
  }
}

/**
 * Tab, frame and hosts of a save prompt message, from the browser-supplied sender.
 */
function getLoginCaptureSender(sender: { url?: string; frameId?: number; tab?: { id?: number; url?: string } }): LoginCaptureSender {
  let tabHost: string | null = null;
  try {
    tabHost = sender.tab?.url ? new URL(sender.tab.url).hostname.toLowerCase() || null : null;
  } catch {
    tabHost = null;
  }
  return { tabId: sender.tab?.id ?? -1, frameId: sender.frameId ?? 0, frameHost: getSenderHostname(sender)?.toLowerCase() ?? null, tabHost };
}

/**
 * Validate a WebAuthn create request against the sender's trusted origin, then forward it to the
 * passkey create flow. Falls back when the sender is untrusted or validation fails.
 */
function handleValidatedWebAuthnCreate(data: WebAuthnBridgeRequest, sender: WebAuthnMessageSender): Promise<unknown> {
  return withTrustedWebAuthnSender(
    sender,
    (ctx) => isValidWebAuthnRequest('create', data, ctx),
    (ctx) => handleWebAuthnCreate({ ...data, origin: ctx.origin }, sender.tab?.id),
    { fallback: true }
  );
}

/**
 * Validate a WebAuthn get request against the sender's trusted origin, then forward it to the
 * passkey get flow. Falls back when the sender is untrusted or validation fails.
 */
function handleValidatedWebAuthnGet(data: WebAuthnBridgeRequest, sender: WebAuthnMessageSender): Promise<unknown> {
  return withTrustedWebAuthnSender(
    sender,
    (ctx) => isValidWebAuthnRequest('get', data, ctx),
    (ctx) => handleWebAuthnGet({ ...data, origin: ctx.origin }, sender.tab?.id),
    { fallback: true }
  );
}

/**
 * Validate a request for the passkeys stored at an rpId against the sender's trusted host, then
 * return the matching passkeys for the inline conditional-autofill dropdown. This only exposes
 * passkeys for an rpId the requesting page is allowed to assert for.
 */
function handleValidatedGetMatchingPasskeys(
  data: { rpId: string; allowCredentialIds?: string[] },
  sender: WebAuthnMessageSender
): Promise<MatchingPasskeysResponse> {
  return withTrustedWebAuthnSender(
    sender,
    async (ctx) => typeof data?.rpId === 'string' && await isRpIdAllowedForCaller(data.rpId, ctx.origin, ctx.host),
    () => handleGetMatchingPasskeys(data),
    { success: false, locked: false, passkeys: [] }
  );
}

/**
 * Validate an inline passkey assertion request against the sender's trusted origin, then sign.
 * The trusted origin is embedded in the signed client data.
 */
function handleValidatedWebAuthnGetAssertion(
  data: { passkeyId: string; manifestId: string; origin: string; publicKey: WebAuthnPublicKeyGetPayload },
  sender: WebAuthnMessageSender
): Promise<WebAuthnAssertionResponse> {
  return withTrustedWebAuthnSender(
    sender,
    async (ctx) => typeof data?.passkeyId === 'string' && typeof data?.manifestId === 'string' && await isValidWebAuthnRequest('get', data, ctx),
    (ctx) => handleWebAuthnGetAssertion({ ...data, origin: ctx.origin }),
    { success: false, error: 'Invalid request' }
  );
}

/*
 * Register alarm listener at top-level scope.
 * [..] Move the event listener registration to the top level of your script.
 * This ensures that Chrome will be able to immediately find and invoke your action's click handler,
 * even if your extension hasn't finished executing its startup logic. [..]
 * See: https://developer.chrome.com/docs/extensions/develop/migrate/to-service-workers
 */
browser.alarms.onAlarm.addListener(handleAutoLockAlarm);

export default defineBackground({
  /**
   * This is the main entry point for the background script.
   *
   * IMPORTANT: This function MUST remain synchronous (no async/await directly in
   * the body). MV3 service workers can be terminated when idle and woken up by
   * events; only listeners registered synchronously during script evaluation are
   * guaranteed to be ready when the next event fires. Any asynchronous setup must
   * run as a fire-and-forget IIFE so this function returns synchronously.
   */
  main() {
    // Keep content scripts (and so a compromised page renderer) out of storage.local where the browser supports it.
    void restrictContentScriptStorage();

    /*
     * Register any synchronous event listeners first, before any await, 
     * so they're attached synchronously on service-worker wake-up.
     */
    browser.commands.onCommand.addListener(async (command) => {
      if (command !== "show-autofill-popup") {
        return;
      }
      try {
        const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
        if (!tab?.id) {
          return;
        }

        const results = await browser.scripting.executeScript({
          target: { tabId: tab.id },
          func: getActiveElementIdentifier,
        });
        const elementIdentifier = results[0]?.result;
        if (elementIdentifier) {
          sendMessage('AUTOFILL_OPEN_POPUP', { elementIdentifier }, tab.id);
        }
      } catch (error) {
        logFailure('Error handling show-autofill-popup command', error);
      }
    });

    /*
     * Listen for messages via @webext-core/messaging.
     */
    onMessage('AUTH_GET_STATUS', () => handleCheckAuthStatus());

    onExtensionPageMessage('AUTH_GET_ENCRYPTION_KEY', () => handleGetEncryptionKey());
    onExtensionPageMessage('AUTH_GET_UNLOCK_KEY_DERIVATION_PARAMS', () => handleGetUnlockKeyDerivationParams());
    onMessage('AUTOFILL_LOGIN_GET_FILTERED_ITEMS', ({ data, sender }) => handleGetFilteredItems(data, getAutofillSender(sender)));
    onMessage('AUTOFILL_LOGIN_SEARCH_ITEMS', ({ data }) => handleGetSearchItems(data));

    onExtensionPageMessage('AUTH_STORE_ACCOUNT_KEY', async ({ data }) => {
      const result = await handleStoreAccountKey(data);
      /*
       * Storing the Account Key means the vault just became unlocked; let content scripts
       * re-query any conditional passkey requests they parked while the vault was locked.
       */
      if (result.success) {
        void broadcastVaultUnlocked();
      }
      return result;
    });
    onExtensionPageMessage('AUTH_STORE_UNLOCK_KEY_DERIVATION_PARAMS', ({ data }) => handleStoreUnlockKeyDerivationParams(data));

    // Login and unlock run in the background so they complete when the popup closes mid-flow.
    onExtensionPageMessage('AUTH_LOGIN', ({ data }) => handleLoginWithPassword(data));
    onExtensionPageMessage('AUTH_LOGIN_TWO_FACTOR', ({ data }) => handleLoginWithTwoFactor(data));
    onExtensionPageMessage('AUTH_LOGIN_MOBILE', ({ data }) => handleLoginWithMobile(data));
    onExtensionPageMessage('AUTH_UNLOCK_PASSWORD', ({ data }) => handleUnlockWithPassword(data));
    onExtensionPageMessage('AUTH_UNLOCK_PIN', ({ data }) => handleUnlockWithPin(data));
    onExtensionPageMessage('AUTH_AWAIT_PENDING', () => handleAwaitPendingAuth());

    onExtensionPageMessage('VAULT_STORE_ENCRYPTED', ({ data }) => handleStoreEncryptedVaultChunk(data));
    onExtensionPageMessage('VAULT_GET_SYNC_STATE', () => handleGetSyncState());

    onExtensionPageMessage('VAULT_SYNC', ({ data }) => handleSyncVault(data));
    onExtensionPageMessage('VAULT_START_SYNC', () => {
      void handleSyncVault().catch(error => logFailure('Background vault sync failed', error));
      return { success: true };
    });
    onExtensionPageMessage('VAULT_GET_LOCAL_MANIFEST_METADATA', () => handleGetLocalManifestMetadata());
    onExtensionPageMessage('VAULT_GET_MIGRATION_STATUS', () => handleGetMigrationStatus());
    onExtensionPageMessage('VAULT_MIGRATE_MANIFEST', () => handleMigrateManifest());
    onExtensionPageMessage('VAULT_TRANSFER_EMAIL_CLAIM', ({ data }) => handleTransferEmailClaim(data));
    onExtensionPageMessage('VAULT_LOCK', () => handleLockVault());
    onExtensionPageMessage('AUTH_CLEAR_SESSION', () => handleClearSession());
    onExtensionPageMessage('VAULT_CLEAR_DATA', () => handleClearVaultData());

    // Sharing runs in the background so moving a folder's contents completes when the popup closes mid-flow.
    onExtensionPageMessage('SHARING_GET_OVERVIEW', () => handleSharingGetOverview());
    onExtensionPageMessage('SHARING_SHARE_FOLDER', ({ data }) => handleSharingShareFolder(data));
    onExtensionPageMessage('SHARING_MOVE_TO_PERSONAL_FOLDER', ({ data }) => handleSharingMoveToPersonalFolder(data));
    onExtensionPageMessage('SHARING_UPDATE_MANIFEST_DETAILS', ({ data }) => handleSharingUpdateManifestDetails(data));
    onExtensionPageMessage('SHARING_INVITE', ({ data }) => handleSharingInvite(data));
    onExtensionPageMessage('SHARING_LOOKUP_FINGERPRINT', ({ data }) => handleSharingLookupFingerprint(data));
    onExtensionPageMessage('SHARING_ACCEPT_INVITATION', ({ data }) => handleSharingAcceptInvitation(data));

    onMessage('POPUP_OPEN', () => handleOpenPopup());
    onMessage('POPUP_OPEN_WITH_ITEM', ({ data }) => handlePopupWithItem(data));
    onMessage('POPUP_OPEN_CREATE_CREDENTIAL', ({ data, sender }) => handleOpenPopupCreateCredential(data, sender, getAutofillSender(sender).pageUrl));
    onExtensionPageMessage('CONTEXT_MENU_TOGGLE', ({ data }) => handleToggleContextMenu(data));

    onExtensionPageMessage('POPUP_PERSIST_FORM_VALUES', ({ data }) => handlePersistFormValues(data));
    onExtensionPageMessage('POPUP_GET_PERSISTED_FORM_VALUES', () => handleGetPersistedFormValues());
    onExtensionPageMessage('POPUP_CLEAR_PERSISTED_FORM_VALUES', () => handleClearPersistedFormValues());

    // Save prompt: logins captured on a page, held per tab until the user answers
    onMessage('LOGIN_CAPTURE_STAGE', ({ data, sender }) => handleStageLoginCapture(data, getLoginCaptureSender(sender)));
    onMessage('LOGIN_CAPTURE_REPORT_FORM_STATE', ({ data, sender }) => handleReportLoginFormState(data, getLoginCaptureSender(sender)));
    onMessage('LOGIN_CAPTURE_GET_PROMPT', ({ sender }) => handleGetPendingLoginPrompt(getLoginCaptureSender(sender)));
    onMessage('LOGIN_CAPTURE_SAVE', ({ data, sender }) => handleSavePendingLogin(data, getLoginCaptureSender(sender)));
    onMessage('LOGIN_CAPTURE_DISMISS', ({ data, sender }) => handleDismissPendingLogin(data, getLoginCaptureSender(sender)));
    browser.tabs.onRemoved.addListener(tabId => void clearPendingLogin(tabId));

    // Local preferences for content scripts, which cannot read storage.local themselves
    onMessage('CONTENT_GET_SETTINGS', ({ sender }) => handleGetContentSettings(getSenderHostname(sender)));
    onMessage('CONTENT_DISABLE_AUTOFILL_FOR_SITE', ({ data, sender }) => handleDisableAutofillForSite(getSenderHostname(sender), data.temporary));
    onMessage('CONTENT_DISMISS_VAULT_LOCKED_POPUP', () => handleDismissVaultLockedPopup());
    onMessage('CONTENT_GET_LANGUAGE', () => handleGetLanguage());

    // TOTP autofill messages
    onMessage('AUTOFILL_TOTP_GET_ITEMS', ({ data, sender }) => handleGetItemsWithTotp(data, getAutofillSender(sender)));
    onMessage('AUTOFILL_TOTP_SEARCH_ITEMS', ({ data }) => handleSearchItemsWithTotp(data));
    onMessage('AUTOFILL_TOTP_GET_CODES', ({ data }) => handleGetTotpCodes(data));
    onMessage('AUTOFILL_TOTP_GENERATE_CODE', ({ data, sender }) => handleGenerateTotpCode(data, getAutofillSender(sender)));

    // Fill data for the one item picked in the in-page popup; records the pick (recently selected, usage)
    onMessage('AUTOFILL_LOGIN_GET_CREDENTIAL', ({ data, sender }) => handleGetAutofillCredential(data, getAutofillSender(sender)));

    // Safety check window: asks the user to confirm a login, 2FA code or identity fill the extension cannot verify on its own
    onExtensionPageMessage('AUTOFILL_GET_SAFETY_CHECK', ({ data }) => handleGetAutofillSafetyCheck(data));
    onExtensionPageMessage('AUTOFILL_RESOLVE_SAFETY_CHECK', ({ data }) => handleResolveAutofillSafetyCheck(data));

    // Card autofill: the page asks, the user picks the card in an extension window
    onMessage('AUTOFILL_CARD_REQUEST', ({ sender }) => handleRequestCardFill(getFrameSender(sender)));
    onMessage('AUTOFILL_CARD_GET_APPROVED', ({ sender }) => handleGetApprovedCardFill(getFrameSender(sender)));
    onExtensionPageMessage('AUTOFILL_CARD_GET_PROMPT', ({ data }) => handleGetCardFillPrompt(data));
    onExtensionPageMessage('AUTOFILL_CARD_RESOLVE_PROMPT', ({ data }) => handleResolveCardFillPrompt(data));
    browser.tabs.onRemoved.addListener(clearApprovedCardFill);

    // Identity autofill: the in-page popup lists the identities, the picked one is handed to the asking frame
    onMessage('AUTOFILL_IDENTITY_GET_ITEMS', ({ sender }) => handleGetIdentityItems(getFrameSender(sender)));
    onMessage('AUTOFILL_IDENTITY_HAS_ITEMS', ({ sender }) => handleHasIdentityItems(getFrameSender(sender)));
    onMessage('AUTOFILL_IDENTITY_GET_FILL', ({ data, sender }) => handleGetIdentityFill(data, getFrameSender(sender)));

    // Record item usage (last used + counts) into the Stats data bucket; autofill from content scripts is recorded by the background
    onExtensionPageMessage('VAULT_RECORD_ITEM_USAGE', ({ data }) => handleRecordItemUsage(data));

    // Two-factor authentication state persistence
    onExtensionPageMessage('AUTH_GET_TWO_FACTOR_STATE', () => handleGetTwoFactorPrompt());
    onExtensionPageMessage('AUTH_CLEAR_TWO_FACTOR_STATE', () => handleClearTwoFactorState());

    // Clipboard management messages
    onMessage('CLIPBOARD_COPIED', () => handleClipboardCopied());
    onExtensionPageMessage('CLIPBOARD_SET_CLEAR_TIMEOUT', ({ data }) => handleSetClipboardClearTimeout(data));
    onExtensionPageMessage('CLIPBOARD_GET_COUNTDOWN_STATE', () => handleGetClipboardCountdownState());

    // Auto-lock management messages
    onMessage('AUTO_LOCK_RESET_TIMER', () => handleResetAutoLockTimer());
    onExtensionPageMessage('AUTO_LOCK_SET_TIMEOUT', ({ data }) => handleSetAutoLockTimeout(data));
    onExtensionPageMessage('POPUP_HEARTBEAT', () => handlePopupHeartbeat());

    // Passkey/WebAuthn settings
    onMessage('AUTOFILL_PASSKEY_GET_SETTINGS', ({ data }) => handleGetWebAuthnSettings(data));

    // WebAuthn ceremony bridge (navigator.credentials.create/get interception)
    onMessage('AUTOFILL_PASSKEY_CREATE', ({ data, sender }) => handleValidatedWebAuthnCreate(data, sender));
    onMessage('AUTOFILL_PASSKEY_GET', ({ data, sender }) => handleValidatedWebAuthnGet(data, sender));
    onMessage('AUTOFILL_PASSKEY_ABORT', ({ data, sender }) => handleAbortWebAuthn(data, sender.tab?.id));
    onMessage('AUTOFILL_PASSKEY_GET_ASSERTION', ({ data, sender }) => handleValidatedWebAuthnGetAssertion(data, sender));

    // Inline conditional passkey autofill
    onMessage('AUTOFILL_PASSKEY_GET_MATCHING', ({ data, sender }) => handleValidatedGetMatchingPasskeys(data, sender));

    // Passkey popup request/response flow
    onExtensionPageMessage('AUTOFILL_PASSKEY_GET_REQUEST', ({ data }) => handleGetRequestData(data));
    onExtensionPageMessage('AUTOFILL_PASSKEY_POPUP_RESPONSE', ({ data }) => handlePasskeyPopupResponse(data));
    onExtensionPageMessage('AUTOFILL_PASSKEY_DISMISS_LOCKED_POPUP', () => handleDismissPasskeyLockedPopup());

    /*
     * Async setup (context menus, alarm restoration) runs in a fire-and-forget
     * IIFE so main() returns synchronously. Listener registrations above are
     * already synchronous and complete before this runs.
     */
    (async () : Promise<void> => {
      try {
        /*
         * Run one-time startup migrations.
         */
        await runStartupMigrations();
      } catch (error) {
        logFailure('Error running startup migrations', error);
      }

      try {
        const isContextMenuEnabled = await LocalPreferencesService.getGlobalContextMenuEnabled();
        if (isContextMenuEnabled) {
          await setupContextMenus();
        }
      } catch (error) {
        logFailure('Error setting up context menus', error);
      }

      try {
        /*
         * Initialize auto-lock alarm system.
         * This ensures the alarm is restored if the service worker was terminated.
         * Note: The alarm listener is registered at top-level scope (see above).
         */
        await initializeAutoLockAlarm();
      } catch (error) {
        logFailure('Error initializing auto-lock alarm', error);
      }
    })();
  }
});

/**
 * Activate AliasVault for the active input element.
 */
function getActiveElementIdentifier() : string {
  const target = document.activeElement;
  if (target instanceof HTMLInputElement) {
    return target.id || target.name || '';
  }
  return '';
}
