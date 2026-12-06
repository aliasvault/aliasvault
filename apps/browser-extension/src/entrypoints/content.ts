/**
 * Content script entry point - handles autofill UI, login detection, and WebAuthn passkey interception
 */

import { setPlatform } from '@aliasvault/client/platform';

import { CONDITIONAL_PASSKEYS_UPDATED_EVENT, hasPendingConditionalRequest, refreshConditionalPasskeyOptions } from '@/entrypoints/contentScript/ConditionalPasskey';
import { fillApprovedCard, fillCard, fillItem, injectIcon, popupDebounceTimeHasPassed, validateInputField } from '@/entrypoints/contentScript/Form';
import { initializeLoginCapture } from '@/entrypoints/contentScript/LoginCapture';
import { consumeUnlockResume, getLastAutofillInput, openAutofillPopup, openTotpPopup, removeExistingPopup, createUpgradeRequiredPopup } from '@/entrypoints/contentScript/Popup';
import contentStyles from '@/entrypoints/contentScript/style.css?inline';
import { initializeWebAuthnInterceptor } from '@/entrypoints/contentScript/WebAuthnInterceptor';

import { isAvAutofillAllowed, isAvSuppressSave } from '@/utils/autofill/Autofill';
import { DEFAULT_POPUP_TYPE, isPopupType, popupTypeForFieldType, POPUP_TYPES, type PopupType } from '@/utils/autofill/PopupTypes';
import { devLog } from '@/utils/devLogger/DevLogger';
import { logFailure } from '@/utils/Diagnostics';
import { CardFormDetector } from '@/utils/formDetector/card/CardFormDetector';
import { DetectedFieldType } from '@/utils/formDetector/FormFields';
import { LoginFormDetector } from '@/utils/formDetector/login/LoginFormDetector';
import { onMessage, sendMessage } from '@/utils/messaging/ExtensionMessaging';
import { ExtensionUiHosts, getDeepActiveElement, getDeepElementById, getDeepEventTarget } from '@/utils/ShadowDom';

import { t } from '@/i18n/StandaloneI18n';
import { extensionPlatform } from '@/platform/ExtensionPlatform';

import { defineContentScript, createShadowRootUi } from '#imports';

setPlatform(extensionPlatform);

/**
 * Background messages that list the stored items matching the current page; each takes `{ pageTitle, matchingMode }` and returns `ItemsResponse`.
 */
type PageMatchMessage = 'GET_FILTERED_ITEMS' | 'GET_ITEMS_WITH_TOTP';

/**
 * Content-side runtime for each popup type: how to open the popup and whether
 * its feature toggle is enabled. Keyed by the shared {@link PopupType} so the
 * compiler enforces that every popup type has an opener + toggle wired up.
 *
 * Add a new entry here when adding a new popup type to {@link POPUP_TYPES}.
 */
const POPUP_RUNTIME: Record<PopupType, {
  /** `requested` is true when the user asked for it (icon, context menu, shortcut) instead of only focusing the field. */
  open: (input: HTMLInputElement, container: HTMLElement, requested: boolean) => void;
  enabled: () => Promise<boolean>;
  /** Checks whether anything on this page would fill the field; left out for cards, which are not tied to a website. */
  matchMessage?: PageMatchMessage;
}> = {
  credentials: {
    /** Opens the in-page list of matching logins. */
    open: (input, container) => openAutofillPopup(input, container),
    /** Resolves true when the user has the credential autofill popup enabled. */
    enabled: async () => (await sendMessage('GET_CONTENT_SETTINGS')).credentialPopupEnabled,
    matchMessage: 'GET_FILTERED_ITEMS',
  },
  totp: {
    /** Opens the in-page list of matching 2FA codes. */
    open: (input, container) => openTotpPopup(input, container),
    /** Resolves true when the user has the TOTP autofill popup enabled. */
    enabled: async () => (await sendMessage('GET_CONTENT_SETTINGS')).totpPopupEnabled,
    matchMessage: 'GET_ITEMS_WITH_TOTP',
  },
  card: {
    /** Focus only shows the icon; the card picker window opens when the user asks for it. */
    open: (input, _container, requested) => {
      if (requested) {
        void fillCard(input);
      }
    },
    /** Resolves true when the user has credit card autofill enabled. */
    enabled: async () => (await sendMessage('GET_CONTENT_SETTINGS')).cardPopupEnabled,
  },
};

/**
 * Whether focusing `input` offers card autofill.
 */
function isCardField(input: HTMLElement): boolean {
  return new CardFormDetector(document, input).getDetectedFieldType() === DetectedFieldType.Card;
}

/** Shadow root mode for inline UIs: open only in E2E builds (WXT_E2E_BUILD) so the test harness can inspect them. */
const SHADOW_ROOT_MODE = import.meta.env.WXT_E2E_BUILD === 'true' ? 'open' : 'closed';

/**
 * Move the `<style>` element WXT injects into the shadow root to an adopted stylesheet, which a page CSP does not block.
 * Safari applies the page's style-src to the `<style>` element (https://bugs.webkit.org/show_bug.cgi?id=291734), 
 * leaving the UI unstyled on strict sites. The `<style>` element is only kept when the browser refuses the adopted sheet.
 * @param shadow - The shadow root created by createShadowRootUi.
 */
function adoptShadowRootStyles(shadow: ShadowRoot): void {
  const styleElement = shadow.querySelector('style');
  if (!styleElement?.textContent) {
    return;
  }

  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(styleElement.textContent);
    shadow.adoptedStyleSheets = [...shadow.adoptedStyleSheets, sheet];
    if (shadow.adoptedStyleSheets.includes(sheet)) {
      styleElement.remove();
    }
  } catch (error) {
    devLog('[AliasVault] Adopting the shadow root stylesheet failed', error);
  }
}

/**
 * Create the shadow root the save prompt is drawn in, separate from the autofill UI so it can show before that is ready.
 * @param ctx - The content script context.
 */
async function createSavePromptContainer(ctx: Parameters<typeof createShadowRootUi>[0]): Promise<HTMLElement> {
  return new Promise<HTMLElement>((resolve, reject) => {
    createShadowRootUi(ctx, {
      name: ExtensionUiHosts.savePrompt,
      position: 'inline',
      anchor: 'body',
      mode: SHADOW_ROOT_MODE,
      css: contentStyles,
      /**
       * Hand out the container once it is mounted.
       */
      onMount(container) {
        /**
         * Keep keys typed in the prompt from triggering shortcuts of the host page.
         */
        const stopPropagation = (e: KeyboardEvent): void => e.stopPropagation();
        container.addEventListener('keydown', stopPropagation);
        container.addEventListener('keyup', stopPropagation);
        container.addEventListener('keypress', stopPropagation);
        resolve(container);
      },
    }).then((ui) => {
      adoptShadowRootStyles(ui.shadow);
      ui.mount();
    }).catch(reject);
  });
}

export default defineContentScript({
  matches: ['<all_urls>'],
  cssInjectionMode: 'manual',
  allFrames: true,
  matchAboutBlank: true,
  runAt: 'document_start',

  /**
   * Main entry point for the content script.
   */
  async main(ctx) {
    if (ctx.isInvalid) {
      return;
    }

    // Initialize WebAuthn interceptor for passkey support
    await initializeWebAuthnInterceptor(ctx);

    // Capture logins for the save prompt.
    let promptContainer: Promise<HTMLElement> | null = null;
    void initializeLoginCapture({
      /**
       * Whether the extension context is gone.
       */
      isInvalid: () => ctx.isInvalid,
      /**
       * The save prompt container, created on first use.
       */
      getPromptContainer: () => promptContainer ??= createSavePromptContainer(ctx),
    });

    // Wait for 750ms to give the host page time to load and to increase the chance that the body is available and ready.
    await new Promise(resolve => setTimeout(resolve, 750));

    // Create a shadow root UI for isolation (use 'open' mode in E2E tests for testability)
    const ui = await createShadowRootUi(ctx, {
      name: ExtensionUiHosts.ui,
      position: 'inline',
      anchor: 'body',
      mode: SHADOW_ROOT_MODE,
      css: contentStyles,
      /**
       * Handle mount.
       */
      onMount(container) {
        /**
         * Stop keyboard event propagation to prevent host page shortcuts from triggering
         * when typing in extension popups (e.g., Discourse "u" shortcut for "go back").
         */
        const handleKeyboardEvent = (e: KeyboardEvent): void => {
          // Only stop propagation if the event originated from within our shadow DOM
          const target = e.target as HTMLElement;
          if (target && container.contains(target)) {
            e.stopPropagation();
          }
        };

        // Capture keyboard events at the container level to prevent bubbling to host page
        container.addEventListener('keydown', handleKeyboardEvent, true);
        container.addEventListener('keyup', handleKeyboardEvent, true);
        container.addEventListener('keypress', handleKeyboardEvent, true);

        /**
         * Handle input field focus.
         */
        const handleFocusIn = async (e: FocusEvent) : Promise<void> => {
          if (ctx.isInvalid) {
            return;
          }

          /*
           * Honour av-disable / av-enable opt-in markers. The nearest ancestor wins, so a host page
           * can globally disable autofill via av-disable="true" on <body> while still opting specific
           * subtrees back in with av-enable="true".
           */
          const focusedElement = getDeepEventTarget(e);

          if (!isAvAutofillAllowed(focusedElement)) {
            devLog('[Autofill] focusin skipped: av-disable marker active for', focusedElement);
            return;
          }

          const { isValid, inputElement } = validateInputField(focusedElement);
          if (!isValid) {
            devLog('[Autofill] focusin skipped: not a fillable input field', focusedElement);
          }
          if (isValid && inputElement) {
            /**
             * Immediately store the original autocomplete value and disable native autocomplete.
             * This must happen as early as possible to prevent native browser autofill from showing.
             */
            const originalAutocomplete = inputElement.getAttribute('autocomplete');
            if (originalAutocomplete && !inputElement.hasAttribute('data-av-autocomplete')) {
              inputElement.setAttribute('data-av-autocomplete', originalAutocomplete);
            }
            inputElement.setAttribute('autocomplete', 'off');

            let detectedFieldType: DetectedFieldType | null = null;
            if (isCardField(inputElement)) {
              detectedFieldType = DetectedFieldType.Card;
            } else {
              const formDetector = new LoginFormDetector(document, inputElement);
              if (!formDetector.containsLoginForm()) {
                devLog('[Autofill] focusin skipped: no login form detected around', inputElement);
                return;
              }

              // Only show popup for autofill-triggerable fields
              detectedFieldType = formDetector.getDetectedFieldType();
            }
            if (!detectedFieldType) {
              devLog('[Autofill] focusin skipped: field did not classify as an autofill-triggerable type', inputElement);
              return;
            }

            // Check if site allows autofill (site-specific disabled sites)
            if (!await isSiteAllowed()) {
              devLog('[Autofill] focusin skipped: autofill is disabled for this site');
              return;
            }

            // Check if we should show autofill UI for this field type
            const popupType = popupTypeForFieldType(detectedFieldType);
            if (!await POPUP_RUNTIME[popupType].enabled()) {
              devLog(`[Autofill] focusin skipped: ${popupType} popup is disabled in settings`);
              return;
            }

            /*
             * Honour av-suppress-save: skip the popup (and the icon) when there is no stored entry
             * that would actually fill this specific field. TOTP-enabled credentials for the TOTP 
             * popup so we don't invite the user to create new TOTP codes on pages where storing 
             * isn't desired by default (e.g. AliasVault's own login / unlock / Enable 2FA forms).
             */
            if (isAvSuppressSave(inputElement) && !await hasMatchForCurrentUrl(popupType)) {
              devLog('[Autofill] focusin skipped: av-suppress-save active and no matching vault items');
              return;
            }

            // Store our detected field type for subsequent clicks
            inputElement.setAttribute('data-av-field-type', detectedFieldType);

            injectIcon(inputElement, container, detectedFieldType);

            // A card field only gets the icon: no popup on focus.
            if (detectedFieldType === DetectedFieldType.Card) {
              return;
            }

            // Only show popup if debounce time has passed
            if (popupDebounceTimeHasPassed()) {
              devLog(`[Autofill] Showing ${popupType} popup for ${detectedFieldType} field`, inputElement);
              await showPopupWithAuthCheck(inputElement, container, popupType);
            } else {
              devLog('[Autofill] Popup suppressed by debounce window (icon still shown)');
            }
          }
        };

        /*
         * Listen for input field focus in the main document.
         */
        document.addEventListener('focusin', handleFocusIn, true);

        /*
         * A conditional passkey request can arrive after the page initially loaded (e.g. an
         * autofocused login field). When passkeys become available, re-open the popup for
         * the focused field so they appear immediately.
         */
        window.addEventListener(CONDITIONAL_PASSKEYS_UPDATED_EVENT, () => {
          if (ctx.isInvalid) {
            return;
          }
          const activeElement = getDeepActiveElement(document);
          if (activeElement) {
            void showPopupForElement(activeElement);
          }
        });

        // When the tab becomes visible, re-query any pending conditional passkey requests
        document.addEventListener('visibilitychange', () => {
          if (ctx.isInvalid || document.hidden || !hasPendingConditionalRequest()) {
            return;
          }
          void refreshConditionalPasskeyOptions();
        });

        // Check if currently something is focused, if so, apply check for that element
        const currentFocusedElement = getDeepActiveElement(document);
        if (currentFocusedElement) {
          showPopupForElement(currentFocusedElement);
        }

        // Listen for popstate events (back/forward navigation)
        window.addEventListener('popstate', () => {
          if (ctx.isInvalid) {
            return;
          }

          removeExistingPopup(container);
        });

        // Listen for messages from the background script
        onMessage('OPEN_AUTOFILL_POPUP', async ({ data }) => {
          const { elementIdentifier, popupType } = data;

          if (!elementIdentifier) {
            return { success: false, error: 'No element identifier provided' };
          }

          const target = getDeepElementById(document, elementIdentifier) ?? document.getElementsByName(elementIdentifier)[0];

          if (isPopupType(popupType)) {
            const { isValid, inputElement } = validateInputField(target);
            if (!isValid || !inputElement) {
              return { success: false, error: 'Invalid input element' };
            }
            injectIcon(inputElement, container, POPUP_TYPES[popupType].fieldType);
            await showPopupWithAuthCheck(inputElement, container, popupType, true);
            return { success: true };
          }

          await showPopupForElement(target, true);

          return { success: true };
        });

        /*
         * A credential was created in the full popup window (opened from this frame's "create new
         * item" flow). Autofill it back into the page form, mirroring the inline quick-create UX. Only
         * the item's reference arrives; the fill data is fetched like for any pick, with this frame as sender.
         */
        onMessage('AUTOFILL_CREATED_ITEM', async ({ data }) => {
          const { item, elementIdentifier } = data;

          if (!item?.Id || !item.ManifestId) {
            return { success: false, error: 'No item provided' };
          }

          /*
           * Resolve the target input: prefer the explicit element identifier, then fall back to
           * the input the autofill popup was most recently shown for on this page.
           */
          let resolvedInput: HTMLInputElement | null = null;
          if (elementIdentifier) {
            const target = getDeepElementById(document, elementIdentifier) ?? document.getElementsByName(elementIdentifier)[0] ?? null;
            const { isValid, inputElement } = validateInputField(target);
            if (isValid && inputElement) {
              resolvedInput = inputElement;
            }
          }
          if (!resolvedInput) {
            resolvedInput = getLastAutofillInput();
          }

          if (!resolvedInput) {
            return { success: false, error: 'No target input found' };
          }

          // Close any open inline popup before filling.
          removeExistingPopup(container);

          // Not awaited, so the popup window can close while the fill (with its typing delay) runs in the page.
          fillItem({ Id: item.Id, ManifestId: item.ManifestId }, resolvedInput).catch((error) => logFailure('[AliasVault] Error autofilling created item', error));

          return { success: true };
        });

        // Another frame of this tab's payment form got a card; ask the background for this frame's share.
        onMessage('CARD_FILL_APPROVED', () => {
          if (!ctx.isInvalid) {
            void fillApprovedCard();
          }
        });

        /*
         * When the vault is unlocked, reopen the autofill popup the user unlocked from, and re-query any pending
         * conditional passkey requests.
         */
        onMessage('VAULT_UNLOCKED', async () => {
          if (ctx.isInvalid) {
            return;
          }

          const resume = consumeUnlockResume();
          if (resume) {
            await showPopupWithAuthCheck(resume.input, container, resume.popupType, true);
          }

          if (hasPendingConditionalRequest()) {
            await refreshConditionalPasskeyOptions();
          }
        });

        /**
         * Check whether at least one stored entry would actually fill the current field for the
         * given popup type. Credentials popup looks at any URL-matched credential; TOTP popup
         * additionally requires the credential to have a stored TOTP secret. Returns false when
         * the vault is locked or when no matches exist — that's what av-suppress-save pages use
         * to decide whether the popup should appear at all.
         */
        async function hasMatchForCurrentUrl(popupType: PopupType): Promise<boolean> {
          const { matchMessage } = POPUP_RUNTIME[popupType];
          if (!matchMessage) {
            return false;
          }
          try {
            const { matchingMode } = await sendMessage('GET_CONTENT_SETTINGS');
            const response = await sendMessage(matchMessage, {
              pageTitle: document.title,
              matchingMode,
            });
            return response.success && (response.items?.length ?? 0) > 0;
          } catch {
            return false;
          }
        }

        /**
         * Check if autofill is disabled for the current site (site-specific settings only).
         * @returns True if site allows autofill, false if site has disabled it
         */
        async function isSiteAllowed(): Promise<boolean> {
          return (await sendMessage('GET_CONTENT_SETTINGS')).siteAutofillAllowed;
        }

        /**
         * Show popup for element.
         */
        async function showPopupForElement(element: Element, forceShow: boolean = false) : Promise<void> {
          const { isValid, inputElement } = validateInputField(element);

          if (!isValid || !inputElement) {
            return;
          }

          if (isCardField(inputElement)) {
            if (forceShow || (await isSiteAllowed() && await POPUP_RUNTIME.card.enabled())) {
              injectIcon(inputElement, container, DetectedFieldType.Card);
            }
            if (forceShow) {
              await showPopupWithAuthCheck(inputElement, container, 'card', true);
            }
            return;
          }

          const formDetector = new LoginFormDetector(document, inputElement);
          if (!formDetector.containsLoginForm()) {
            devLog('[Autofill] showPopupForElement skipped: no login form detected around', inputElement);
            return;
          }

          const detectedFieldType = formDetector.getDetectedFieldType();
          const popupType = popupTypeForFieldType(detectedFieldType);

          /*
           * av-suppress-save respects forceShow (e.g. explicit OPEN_AUTOFILL_POPUP from context menu)
           * but otherwise hides the popup unless a stored entry actually matches this field type
           * (credential for the credentials popup, credential-with-TOTP for the TOTP popup).
           */
          if (!forceShow && isAvSuppressSave(inputElement) && !await hasMatchForCurrentUrl(popupType)) {
            return;
          }

          /**
           * By default we check if the site allows autofill and if the field is autofill-triggerable
           * but if forceShow is true, we show the popup regardless.
           */
          const canShowPopup = forceShow || (await isSiteAllowed() && formDetector.isAutofillTriggerableField());

          if (!canShowPopup) {
            devLog('[Autofill] showPopupForElement skipped: site disabled or field not autofill-triggerable', inputElement);
          }

          if (canShowPopup) {
            /*
             * Check the per-popup-type feature toggle (credential vs TOTP, etc.), unless the
             * popup was explicitly requested (keyboard shortcut / context menu = force show).
             */
            if (!forceShow && !await POPUP_RUNTIME[popupType].enabled()) {
              return;
            }

            injectIcon(inputElement, container, detectedFieldType ?? undefined);
            await showPopupWithAuthCheck(inputElement, container, popupType, forceShow);
          }
        }

        /**
         * Show popup with auth check.
         * @param inputElement - The input element to show the popup for.
         * @param container - The container element.
         * @param popupType - Which popup to open (defaults to credentials).
         * @param forceShow - When true, bypass the popup's feature toggle (e.g. for explicit context menu actions).
         */
        async function showPopupWithAuthCheck(inputElement: HTMLInputElement, container: HTMLElement, popupType: PopupType = DEFAULT_POPUP_TYPE, forceShow: boolean = false) : Promise<void> {
          try {
            // Check auth status and pending migrations in a single call
            const authStatus = await sendMessage('CHECK_AUTH_STATUS');

            if (authStatus.isVaultLocked) {
              // Check if the user has dismissed the vault locked popup
              const { vaultLockedDismissUntil: dismissUntil } = await sendMessage('GET_CONTENT_SETTINGS');
              if (dismissUntil && Date.now() < dismissUntil) {
                // User has dismissed the popup, don't show it again
                return;
              }

              // Vault is locked, show vault locked popup
              const { createVaultLockedPopup } = await import('@/entrypoints/contentScript/Popup');
              createVaultLockedPopup(inputElement, container, popupType);
              return;
            }

            /*
             * Check if the vault requires a migration, if so, show a popup to the user.
             */
            if (authStatus.requiresLegacySqliteBlobMigration || authStatus.requiresManifestMigration) {
              // Show upgrade required popup
              await createUpgradeRequiredPopup(inputElement, container, await t('content.vaultUpgradeRequired'));
              return;
            }

            if (authStatus.error) {
              // Show upgrade required popup for version-related errors
              await createUpgradeRequiredPopup(inputElement, container, authStatus.error);
              return;
            }

            /*
             * Dispatch via the popup runtime registry. Feature toggle is re-checked
             * here for defensive consistency; explicit context menu actions bypass it via forceShow.
             */
            const runtime = POPUP_RUNTIME[popupType];
            if (forceShow || await runtime.enabled()) {
              runtime.open(inputElement, container, forceShow);
            }
            // If disabled, don't show any popup (user can rely on clipboard auto-copy for TOTP)
          } catch (error) {
            logFailure('[AliasVault] Error checking vault status', error);
            // Fall back to normal autofill popup if check fails
            POPUP_RUNTIME[DEFAULT_POPUP_TYPE].open(inputElement, container, forceShow);
          }
        }
      },
    });

    // Mount the UI to create the shadow root
    adoptShadowRootStyles(ui.shadow);
    ui.autoMount();
  },
});