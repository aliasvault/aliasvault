/**
 * Content script entry point - handles autofill UI, login detection, and WebAuthn passkey interception
 */

import { setPlatform } from '@aliasvault/client/platform';
import { ItemTypes } from '@aliasvault/models/vault';

import { CONDITIONAL_PASSKEYS_UPDATED_EVENT, hasPendingConditionalRequest, refreshConditionalPasskeyOptions } from '@/entrypoints/contentScript/ConditionalPasskey';
import { fillApprovedCard, fillCard, fillIdentity, fillItem, injectIcon, isIdentityFillRunning, popupDebounceTimeHasPassed, validateInputField } from '@/entrypoints/contentScript/Form';
import { initializeLoginCapture } from '@/entrypoints/contentScript/LoginCapture';
import { consumeUnlockResume, getLastAutofillInput, openListAutofillPopup, openTotpAutofillPopup, removeExistingPopup, createUpgradeRequiredPopup } from '@/entrypoints/contentScript/Popup';
import contentStyles from '@/entrypoints/contentScript/style.css?inline';
import { initializeWebAuthnInterceptor } from '@/entrypoints/contentScript/WebAuthnInterceptor';

import { isAvAutofillAllowed, isAvSuppressSave } from '@/utils/autofill/Autofill';
import { DEFAULT_POPUP_TYPE, isPopupType, popupTypeForFieldType, POPUP_TYPES, type PopupType } from '@/utils/autofill/PopupTypes';
import { devLog } from '@/utils/devLogger/DevLogger';
import { logFailure } from '@/utils/Diagnostics';
import { detectFieldTypes } from '@/utils/formDetector/FieldTypeDetection';
import { IdentityFormDetector } from '@/utils/formDetector/identity/IdentityFormDetector';
import { onMessage, sendMessage } from '@/utils/messaging/ExtensionMessaging';
import { ExtensionUiHosts, getDeepActiveElement, getDeepElementById, getDeepEventTarget } from '@/utils/ShadowDom';
import type { ContentSettings } from '@/utils/types/messaging/ContentSettings';

import { t } from '@/i18n/StandaloneI18n';
import { extensionPlatform } from '@/platform/ExtensionPlatform';

import { defineContentScript, createShadowRootUi } from '#imports';

setPlatform(extensionPlatform);

/**
 * Whether the background lists at least one saved item for this page.
 */
async function pageHasMatchingItems(message: 'AUTOFILL_LOGIN_GET_FILTERED_ITEMS' | 'AUTOFILL_TOTP_GET_ITEMS'): Promise<boolean> {
  try {
    const { matchingMode } = await sendMessage('CONTENT_GET_SETTINGS');
    const response = await sendMessage(message, { pageTitle: document.title, matchingMode });
    return response.success && (response.items?.length ?? 0) > 0;
  } catch {
    return false;
  }
}

/**
 * Content-side runtime for each popup type: how to open the popup and whether
 * its feature toggle is enabled. Keyed by the shared {@link PopupType} so the
 * compiler enforces that every popup type has an opener + toggle wired up.
 *
 * Add a new entry here when adding a new popup type to {@link POPUP_TYPES}.
 */
const POPUP_RUNTIME: Record<PopupType, {
  /** Opens the popup for the field. The login and identity popup types share one popup, with a tab for each of `popupTypes`. */
  open: (input: HTMLInputElement, container: HTMLElement, popupTypes: PopupType[]) => void;
  /** Whether the user has this popup type turned on. */
  enabled: (settings: ContentSettings) => boolean;
  /**
   * Whether focusing the field opens the popup; otherwise focus only shows the icon, and the popup opens when the user asks for it.
   * Asked only right before the popup would open, so it may count the opens.
   */
  openOnFocus: (input: HTMLInputElement) => boolean;
  /**
   * Whether the vault has an item for this page. On an `av-suppress-save` page the popup only opens when this resolves true;
   * a popup type without it (card, identity) never opens there.
   */
  hasMatchingItems?: () => Promise<boolean>;
  /** Whether `open` shows an extension window that unlocks a locked vault itself, instead of the in-page "vault locked" popup. */
  unlocksInWindow?: boolean;
}> = {
  credentials: {
    open: openListAutofillPopup,
    /** Whether the user has the credential autofill popup enabled. */
    enabled: (settings) => settings.credentialPopupEnabled,
    /** Always. */
    openOnFocus: () => true,
    /** Resolves true when a saved login matches this page. */
    hasMatchingItems: () => pageHasMatchingItems('AUTOFILL_LOGIN_GET_FILTERED_ITEMS'),
  },
  totp: {
    /** Opens the 2FA code popup. */
    open: (input, container) => openTotpAutofillPopup(input, container),
    /** Whether the user has the TOTP autofill popup enabled. */
    enabled: (settings) => settings.totpPopupEnabled,
    /** Always. */
    openOnFocus: () => true,
    /** Resolves true when a saved login with a 2FA code matches this page. */
    hasMatchingItems: () => pageHasMatchingItems('AUTOFILL_TOTP_GET_ITEMS'),
  },
  card: {
    /** Opens the card picker window. */
    open: (input) => void fillCard(input),
    /** Whether the user has credit card autofill enabled. */
    enabled: (settings) => settings.cardPopupEnabled,
    /** Never: the card window opens from the icon. */
    openOnFocus: () => false,
    unlocksInWindow: true,
  },
  identity: {
    open: openListAutofillPopup,
    /** Whether the user has identity autofill enabled. */
    enabled: (settings) => settings.identityPopupEnabled,
    openOnFocus: takeIdentityAutoOpen,
  },
};

/** How many times a name or address field opens the identity popup by itself in one form; after that it only opens from the icon. */
const MAX_IDENTITY_AUTO_OPENS = 2;

/** How many times a name or address field opened the identity popup by itself, per form (or per page for fields outside a form). */
const identityAutoOpens = new WeakMap<HTMLFormElement | Document, number>();

/**
 * Whether focusing the field opens the identity popup: the email field and its confirmation always, like a login field, and the
 * other trigger fields at most {@link MAX_IDENTITY_AUTO_OPENS} times per form, counting the open.
 */
function takeIdentityAutoOpen(input: HTMLInputElement): boolean {
  const detector = new IdentityFormDetector(document, input);
  if (detector.isEmailField()) {
    return true;
  }
  if (!detector.isTriggerField()) {
    devLog('[Autofill] Identity popup not opened on focus: no trigger field (icon still shown)', input);
    return false;
  }

  const form = detector.getForm().form ?? document;
  const opens = identityAutoOpens.get(form) ?? 0;
  if (opens >= MAX_IDENTITY_AUTO_OPENS) {
    devLog('[Autofill] Identity popup not opened on focus: opened', opens, 'times in this form already (icon still shown)', input);
    return false;
  }
  identityAutoOpens.set(form, opens + 1);
  return true;
}

/**
 * Whether focusing the field opens the popup of `popupType`: the user has the popup on focus turned on, and the type opens on focus.
 */
async function opensOnFocus(input: HTMLInputElement, popupType: PopupType): Promise<boolean> {
  if (!(await sendMessage('CONTENT_GET_SETTINGS')).popupOnFocus) {
    devLog('[Autofill] Popup not opened on focus: turned off in settings (icon still shown)', input);
    return false;
  }
  return POPUP_RUNTIME[popupType].openOnFocus(input);
}

/**
 * The popup types that can fill a field, the one that claims it first, and whether they may be stored on the field for its next
 * focus. While the vault holds no identity (or is locked) the identity type counts as turned off.
 * @param includeDisabled - Also detect the form types that are turned off, for an explicit request to open the popup.
 */
async function detectPopupTypes(field: HTMLInputElement, includeDisabled: boolean = false): Promise<{ popupTypes: PopupType[]; storable: boolean }> {
  const settings = await sendMessage('CONTENT_GET_SETTINGS');
  const disabledTypes = (Object.keys(POPUP_TYPES) as PopupType[]).filter(popupType => !includeDisabled && !POPUP_RUNTIME[popupType].enabled(settings));

  /**
   * The popup types for the field, without the skipped ones.
   */
  const detect = (skippedTypes: PopupType[]): PopupType[] => detectFieldTypes(document, field, skippedTypes.map(popupType => POPUP_TYPES[popupType].fieldType)).map(popupTypeForFieldType);

  const popupTypes = detect(disabledTypes);
  if (includeDisabled || !popupTypes.includes('identity') || await sendMessage('AUTOFILL_IDENTITY_HAS_ITEMS')) {
    return { popupTypes, storable: true };
  }
  return { popupTypes: detect([...disabledTypes, 'identity']), storable: false };
}

/**
 * The popup types that have a saved item for this page; on an `av-suppress-save` page only those open.
 */
async function popupTypesWithMatchingItems(popupTypes: PopupType[]): Promise<PopupType[]> {
  const hasItems = await Promise.all(popupTypes.map(async popupType => await POPUP_RUNTIME[popupType].hasMatchingItems?.() ?? false));
  return popupTypes.filter((_, index) => hasItems[index]);
}

/** Mount inline UIs next to the body, not in it: in a rich text editor frame the body is the content that gets saved. */
const UI_MOUNT = { anchor: 'body', append: 'after' } as const;

/** Press events kept inside inline UIs, so a page modal that closes on an outside click stays open while the user clicks in them. */
const PRESS_EVENTS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click'];

/** Shadow root mode for inline UIs: open only in E2E builds (WXT_E2E_BUILD) so the test harness can inspect them. */
const SHADOW_ROOT_MODE = import.meta.env.WXT_E2E_BUILD === 'true' ? 'open' : 'closed';

/**
 * Mark the UI host as a top layer element for React Aria (HeroUI, NextUI). Its modals see presses in the capture phase, before
 * {@link PRESS_EVENTS} are stopped, and only leave elements with this attribute out of their outside click and focus checks.
 * @param host - The shadow host created by createShadowRootUi.
 */
function markAsReactAriaTopLayer(host: HTMLElement): void {
  host.setAttribute('data-react-aria-top-layer', 'true');
}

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
      ...UI_MOUNT,
      mode: SHADOW_ROOT_MODE,
      css: contentStyles,
      isolateEvents: PRESS_EVENTS,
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
      markAsReactAriaTopLayer(ui.shadowHost);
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
      ...UI_MOUNT,
      mode: SHADOW_ROOT_MODE,
      css: contentStyles,
      isolateEvents: PRESS_EVENTS,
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
          if (ctx.isInvalid || isIdentityFillRunning()) {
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

            // The popup types turned off in settings are not detected.
            const { popupTypes: detectedTypes, storable } = await detectPopupTypes(inputElement);
            if (detectedTypes.length === 0) {
              devLog('[Autofill] focusin skipped: field did not classify as an autofill-triggerable type', inputElement);
              return;
            }

            // Check if site allows autofill (site-specific disabled sites)
            if (!await isSiteAllowed()) {
              devLog('[Autofill] focusin skipped: autofill is disabled for this site');
              return;
            }

            /*
             * Honour av-suppress-save: skip the popup (and the icon) when there is no stored entry
             * that would actually fill this specific field. TOTP-enabled credentials for the TOTP
             * popup so we don't invite the user to create new TOTP codes on pages where storing
             * isn't desired by default (e.g. AliasVault's own login / unlock / Enable 2FA forms).
             */
            const popupTypes = isAvSuppressSave(inputElement) ? await popupTypesWithMatchingItems(detectedTypes) : detectedTypes;
            if (popupTypes.length === 0) {
              devLog('[Autofill] focusin skipped: av-suppress-save active and no matching vault items');
              return;
            }

            // Store our detected field types for subsequent clicks
            if (storable) {
              inputElement.setAttribute('data-av-field-type', popupTypes.map(popupType => POPUP_TYPES[popupType].fieldType).join(' '));
            }

            injectIcon(inputElement, container, popupTypes);

            // Only show popup if debounce time has passed
            if (!popupDebounceTimeHasPassed()) {
              devLog('[Autofill] Popup suppressed by debounce window (icon still shown)');
              return;
            }

            if (await opensOnFocus(inputElement, popupTypes[0])) {
              devLog(`[Autofill] Showing ${popupTypes.join(' + ')} popup`, inputElement);
              await showPopupWithAuthCheck(inputElement, container, popupTypes);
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
        onMessage('AUTOFILL_OPEN_POPUP', async ({ data }) => {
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
            injectIcon(inputElement, container, [popupType]);
            await showPopupWithAuthCheck(inputElement, container, [popupType], true);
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
        onMessage('AUTOFILL_LOGIN_CREATED_ITEM', async ({ data }) => {
          const { item, itemType, elementIdentifier } = data;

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
          const fillCreatedItem = itemType === ItemTypes.Identity ? fillIdentity : fillItem;
          fillCreatedItem({ Id: item.Id, ManifestId: item.ManifestId }, resolvedInput).catch((error) => logFailure('[AliasVault] Error autofilling created item', error));

          return { success: true };
        });

        // Another frame of this tab's payment form got a card; ask the background for this frame's share.
        onMessage('AUTOFILL_CARD_APPROVED', () => {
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
            // Detect again: the identity type counts as turned off while the vault is locked.
            const { popupTypes } = await detectPopupTypes(resume.input);
            await showPopupWithAuthCheck(resume.input, container, popupTypes.length > 0 ? popupTypes : resume.popupTypes, true);
          }

          if (hasPendingConditionalRequest()) {
            await refreshConditionalPasskeyOptions();
          }
        });

        /**
         * Check if autofill is disabled for the current site (site-specific settings only).
         * @returns True if site allows autofill, false if site has disabled it
         */
        async function isSiteAllowed(): Promise<boolean> {
          return (await sendMessage('CONTENT_GET_SETTINGS')).siteAutofillAllowed;
        }

        /**
         * Show the icon and popup for an element. `forceShow` is an explicit request (keyboard shortcut), which skips the site
         * and feature checks and opens the credentials popup for a field no form type claims.
         */
        async function showPopupForElement(element: Element, forceShow: boolean = false) : Promise<void> {
          const { isValid, inputElement } = validateInputField(element);

          if (!isValid || !inputElement) {
            return;
          }

          const { popupTypes: detectedTypes } = await detectPopupTypes(inputElement, forceShow);
          if (detectedTypes.length === 0 && !forceShow) {
            devLog('[Autofill] showPopupForElement skipped: field did not classify as an autofill-triggerable type', inputElement);
            return;
          }

          /*
           * av-suppress-save respects forceShow but otherwise hides the popup unless a stored entry actually matches this field type
           * (credential for the credentials popup, credential-with-TOTP for the TOTP popup).
           */
          let popupTypes = detectedTypes.length > 0 ? detectedTypes : [DEFAULT_POPUP_TYPE];
          if (!forceShow && isAvSuppressSave(inputElement)) {
            popupTypes = await popupTypesWithMatchingItems(popupTypes);
            if (popupTypes.length === 0) {
              return;
            }
          }

          if (!forceShow && !await isSiteAllowed()) {
            devLog('[Autofill] showPopupForElement skipped: autofill is disabled for this site', inputElement);
            return;
          }

          // A popup that is already open is refreshed, so passkeys that arrive or go away later also show in one opened from the icon.
          const popupIsOpen = container.querySelector('#aliasvault-credential-popup') !== null;
          injectIcon(inputElement, container, popupTypes);
          if (forceShow || popupIsOpen || await opensOnFocus(inputElement, popupTypes[0])) {
            await showPopupWithAuthCheck(inputElement, container, popupTypes, forceShow);
          }
        }

        /**
         * Show popup with auth check.
         * @param inputElement - The input element to show the popup for.
         * @param container - The container element.
         * @param popupTypes - The popup types that can fill the field, the first one deciding which popup opens (defaults to credentials).
         * @param forceShow - When true, bypass the popup's feature toggle (e.g. for explicit context menu actions).
         */
        async function showPopupWithAuthCheck(inputElement: HTMLInputElement, container: HTMLElement, popupTypes: PopupType[] = [DEFAULT_POPUP_TYPE], forceShow: boolean = false) : Promise<void> {
          const [popupType = DEFAULT_POPUP_TYPE] = popupTypes;
          try {
            // Check auth status and pending migrations in a single call
            const authStatus = await sendMessage('AUTH_GET_STATUS');

            if (authStatus.isVaultLocked && !POPUP_RUNTIME[popupType].unlocksInWindow) {
              // Check if the user has dismissed the vault locked popup
              const { vaultLockedDismissUntil: dismissUntil } = await sendMessage('CONTENT_GET_SETTINGS');
              if (dismissUntil && Date.now() < dismissUntil) {
                // User has dismissed the popup, don't show it again
                return;
              }

              // Vault is locked, show vault locked popup
              const { createVaultLockedPopup } = await import('@/entrypoints/contentScript/Popup');
              createVaultLockedPopup(inputElement, container, popupTypes);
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
            if (forceShow || runtime.enabled(await sendMessage('CONTENT_GET_SETTINGS'))) {
              runtime.open(inputElement, container, popupTypes);
            }
            // If disabled, don't show any popup (user can rely on clipboard auto-copy for TOTP)
          } catch (error) {
            logFailure('[AliasVault] Error checking vault status', error);
            // Fall back to normal autofill popup if check fails
            POPUP_RUNTIME[DEFAULT_POPUP_TYPE].open(inputElement, container, [DEFAULT_POPUP_TYPE]);
          }
        }
      },
    });

    // Mount the UI to create the shadow root
    adoptShadowRootStyles(ui.shadow);
    markAsReactAriaTopLayer(ui.shadowHost);
    ui.autoMount();
  },
});