/**
 * WebAuthn Interceptor - Handles communication between page and extension
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import { sendMessage } from '@/utils/messaging/ExtensionMessaging';
import {
  cloneWebAuthnEventDetail,
  validateWebAuthnEventDetail
} from '@/utils/passkey/WebAuthnRequestValidation';
import type { WebAuthnCreateEventDetail, WebAuthnGetEventDetail } from '@/utils/passkey/WebAuthnTypes';

import { clearConditionalPasskeyRequestIfMatches, registerConditionalPasskeyRequest } from './ConditionalPasskey';

import { browser } from '#imports';

// Firefox-specific global function for cloning objects into page context
declare function cloneInto<T>(obj: T, targetScope: any): T;

let interceptorInitialized = false;

/**
 * Track last cancelled request to prevent rapid-fire popups.
 * This is used to track the last time a WebAuthn request was cancelled.
 * Some websites try to automatically re-trigger a WebAuthn request after a cancellation.
 * which results in a jarring UX for the user.
 * This cooldown prevents rapid-fire popups by waiting for a short period after a cancellation.
 */
let lastCancelledTimestamp = 0;
const CANCEL_COOLDOWN_MS = 500; // 500ms cooldown after a recent cancellation

/** The requests of this page that are still being handled; an aborted request is removed. */
const activeRequestIds = new Set<string>();

/** The request the passkey window is open for, if any. */
let windowRequestId: string | null = null;

/**
 * Check if page is ready for WebAuthn interactions.
 * Safari and other browsers can trigger WebAuthn requests during URL autocomplete
 * or page prefetch, which creates popups before the user actually navigates to the page.
 * We check if the document is visible and interactive to prevent these spurious requests.
 */
function isPageReadyForWebAuthn(): boolean {
  // If page is hidden (prefetch/background tab), block the request
  if (document.hidden || document.visibilityState === 'hidden') {
    return false;
  }

  // If document is still loading (not even interactive), block the request
  if (document.readyState === 'loading') {
    return false;
  }

  // Page is visible and at least interactive - allow the request
  return true;
}

/**
 * Check whether a frame has the same origin as every ancestor frame.
 * Cross-origin iframe WebAuthn requires browser-level Permissions Policy checks,
 * so AliasVault must fall back to native WebAuthn when any ancestor differs.
 */
export function isSameOriginWithAncestors(currentWindow: Window = window): boolean {
  let frame: Window = currentWindow;
  const expectedOrigin = currentWindow.location.origin;

  while (frame !== frame.parent) {
    try {
      if (frame.parent.location.origin !== expectedOrigin) {
        return false;
      }
      frame = frame.parent;
    } catch {
      return false;
    }
  }

  return true;
}

/**
 * Dispatch an event to the page. Firefox only lets the page read the detail after cloning it into the page context.
 */
function dispatchToPage(eventName: string, detail: any): void {
  const eventDetail = typeof cloneInto !== 'undefined'
    ? cloneInto(JSON.parse(JSON.stringify(detail)), (window as any).wrappedJSObject || window)
    : detail;

  window.dispatchEvent(new CustomEvent(eventName, { detail: eventDetail }));
}

/**
 * Let the user answer a request in the passkey window and send the answer to the page, unless the page aborts it first.
 */
async function askUserInWindow(
  message: 'AUTOFILL_PASSKEY_CREATE' | 'AUTOFILL_PASSKEY_GET',
  { requestId, publicKey, origin }: WebAuthnCreateEventDetail | WebAuthnGetEventDetail,
  dispatchResponse: (detail: any) => void
): Promise<void> {
  if (!activeRequestIds.has(requestId)) {
    return;
  }

  windowRequestId = requestId;
  dispatchToPage('aliasvault:webauthn:received', { requestId });

  try {
    const result = await sendMessage(message, { requestId, publicKey, origin });
    if (!activeRequestIds.has(requestId)) {
      return;
    }

    // Track if user cancelled to enable cooldown
    if (result?.cancelled) {
      lastCancelledTimestamp = Date.now();
    }

    dispatchResponse({ requestId, ...result });
  } finally {
    if (windowRequestId === requestId) {
      windowRequestId = null;
    }
  }
}

/**
 * Initialize the WebAuthn interceptor
 */
export async function initializeWebAuthnInterceptor(_ctx: any): Promise<void> {
  if (interceptorInitialized) {
    return;
  }

  // Tell the page script whether AliasVault handles passkeys in this frame
  window.addEventListener('aliasvault:webauthn:availability', async (event: any) => {
    const requestId = event.detail?.requestId;
    if (typeof requestId !== 'string') {
      return;
    }

    const enabled = isSameOriginWithAncestors() && await isWebAuthnInterceptionEnabled();
    dispatchToPage('aliasvault:webauthn:availability:response', { requestId, enabled });
  });

  // Listen for WebAuthn create events from the page
  window.addEventListener('aliasvault:webauthn:create', async (event: any) => {
    const detail = cloneWebAuthnEventDetail<WebAuthnCreateEventDetail>(event.detail);
    const requestId = typeof detail?.requestId === 'string' ? detail.requestId : undefined;

    /** Send the response for this request back to the page. */
    const dispatchResponse = (detail: any): void => dispatchToPage('aliasvault:webauthn:create:response', detail);

    if (requestId) {
      activeRequestIds.add(requestId);
    }

    try {
      if (!isSameOriginWithAncestors()) {
        dispatchResponse({
          requestId,
          fallback: true
        });
        return;
      }

      if (!validateWebAuthnEventDetail('create', detail, window.location.origin)) {
        dispatchResponse({
          requestId,
          fallback: true
        });
        return;
      }

      /**
       * Note: We don't block create (registration) requests based on page readiness.
       * Registration is always user-initiated (button click), so it's never spurious.
       */

      // Check if we're in cooldown period after a recent cancellation
      const now = Date.now();
      if (lastCancelledTimestamp > 0 && (now - lastCancelledTimestamp) < CANCEL_COOLDOWN_MS) {
        // Silently fall back to native implementation during cooldown
        dispatchResponse({
          requestId,
          fallback: true
        });
        return;
      }

      // Check if passkey provider is enabled
      const enabled = await isWebAuthnInterceptionEnabled();
      if (!enabled) {
        // If disabled, signal fallback to native browser implementation
        dispatchResponse({
          requestId,
          fallback: true
        });
        return;
      }

      await askUserInWindow('AUTOFILL_PASSKEY_CREATE', detail, dispatchResponse);
    } catch (error: any) {
      dispatchResponse({
        requestId,
        error: error.message
      });
    } finally {
      activeRequestIds.delete(requestId as string);
    }
  });

  // Listen for WebAuthn get events from the page
  window.addEventListener('aliasvault:webauthn:get', async (event: any) => {
    const detail = cloneWebAuthnEventDetail<WebAuthnGetEventDetail>(event.detail);
    const requestId = typeof detail?.requestId === 'string' ? detail.requestId : undefined;

    /** Send the response for this request back to the page. */
    const dispatchResponse = (detail: any): void => dispatchToPage('aliasvault:webauthn:get:response', detail);

    if (requestId) {
      activeRequestIds.add(requestId);
    }

    try {
      if (!isSameOriginWithAncestors()) {
        dispatchResponse({
          requestId,
          fallback: true
        });
        return;
      }

      if (!validateWebAuthnEventDetail('get', detail, window.location.origin)) {
        dispatchResponse({
          requestId,
          fallback: true
        });
        return;
      }

      const { publicKey, origin } = detail;

      // Check if passkey provider is enabled
      const enabled = await isWebAuthnInterceptionEnabled();
      if (!enabled) {
        // If disabled, signal fallback to native browser implementation
        dispatchResponse({
          requestId,
          fallback: true
        });
        return;
      }

      /*
       * Conditional mediation is passive passkey autofill. Rather than opening a modal, ask
       * the background for matching passkeys and, if we have any, offer them in the autofill
       * dropdown.
       */
      if (detail.mediation === 'conditional') {
        const rpId = publicKey.rpId || new URL(origin).hostname;
        const allowCredentialIds = publicKey.allowCredentials?.map((cred) => cred.id);

        // Don't query the vault for hidden/prefetch tabs, leave the request pending.
        const hidden = document.hidden || document.visibilityState === 'hidden';

        const matching = hidden
          ? null
          : await sendMessage('AUTOFILL_PASSKEY_GET_MATCHING', { rpId, allowCredentialIds });
        const passkeys = (matching && matching.success && !matching.locked && matching.passkeys.length > 0)
          ? matching.passkeys
          : [];

        // The page aborted the request during the lookup.
        if (!activeRequestIds.has(requestId as string)) {
          return;
        }

        /*
         * Always park the request, even when the vault is locked or nothing matches right now.
         * This so when the vault is unlocked and passkeys are available, they are immediately offered.
         */
        registerConditionalPasskeyRequest({
          requestId: requestId as string,
          origin,
          publicKey,
          rpId,
          allowCredentialIds,
          passkeys,
          respond: dispatchResponse
        });

        return;
      }

      // Block modal requests if page isn't ready (prevents prefetch/autocomplete popups)
      if (!isPageReadyForWebAuthn()) {
        dispatchResponse({
          requestId,
          fallback: true
        });
        return;
      }

      // Check if we're in cooldown period after a recent cancellation
      const now = Date.now();
      if (lastCancelledTimestamp > 0 && (now - lastCancelledTimestamp) < CANCEL_COOLDOWN_MS) {
        // Silently fall back to native implementation during cooldown
        dispatchResponse({
          requestId,
          fallback: true
        });
        return;
      }

      await askUserInWindow('AUTOFILL_PASSKEY_GET', detail, dispatchResponse);
    } catch (error: any) {
      dispatchResponse({
        requestId,
        error: error.message
      });
    } finally {
      activeRequestIds.delete(requestId as string);
    }
  });

  /*
   * The page aborted a request (for a conditional get() typically to re-arm it with a fresh challenge). Drop the parked
   * request or close the passkey window.
   */
  window.addEventListener('aliasvault:webauthn:abort', (event: any) => {
    const abortedId = event?.detail?.requestId;
    if (typeof abortedId !== 'string') {
      return;
    }

    activeRequestIds.delete(abortedId);
    clearConditionalPasskeyRequestIfMatches(abortedId);
    if (windowRequestId === abortedId) {
      void sendMessage('AUTOFILL_PASSKEY_ABORT', { requestId: abortedId }).catch(() => {});
    }
  });

  // Inject the page script; Chrome and Edge run it as the MAIN-world content script webauthn-main.content.ts instead
  if (!import.meta.env.CHROME && !import.meta.env.EDGE) {
    const script = document.createElement('script');
    script.src = browser.runtime.getURL('/webauthn.js');
    script.async = true;
    (document.head || document.documentElement).appendChild(script);
    /**
     * onload
     */
    script.onload = () : void => {
      script.remove();
    };
    /**
     * onerror
     */
    script.onerror = () : void => {
      // Ignore
    };
  }

  interceptorInitialized = true;
}

/**
 * Check if WebAuthn interception is enabled for the current site
 */
export async function isWebAuthnInterceptionEnabled(): Promise<boolean> {
  try {
    const response = await sendMessage('AUTOFILL_PASSKEY_GET_SETTINGS', {
      url: window.location.href
    });
    return response.enabled ?? false;
  } catch {
    return false;
  }
}
