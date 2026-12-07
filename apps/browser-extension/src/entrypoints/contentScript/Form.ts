import { openListAutofillPopup, openTotpAutofillPopup, removeExistingPopup } from '@/entrypoints/contentScript/Popup';
import { placeUiForInput } from '@/entrypoints/contentScript/TopLayer';

import { type PopupType } from '@/utils/autofill/PopupTypes';
import { LOGO_MARK_SVG } from '@/utils/constants/logo';
import { logFailure } from '@/utils/Diagnostics';
import { CardFormDetector, getCardFields } from '@/utils/formDetector/card/CardFormDetector';
import { CardFormFiller } from '@/utils/formDetector/card/CardFormFiller';
import { IdentityFormDetector } from '@/utils/formDetector/identity/IdentityFormDetector';
import type { IdentityFormFields } from '@/utils/formDetector/identity/IdentityFormFields';
import { IdentityFormFiller } from '@/utils/formDetector/identity/IdentityFormFiller';
import { LoginFormDetector } from '@/utils/formDetector/login/LoginFormDetector';
import { LoginFormFiller } from '@/utils/formDetector/login/LoginFormFiller';
import { findSplitTotpInputs, isSplitTotpBox } from '@/utils/formDetector/totp/SplitTotpInputs';
import { sendMessage } from '@/utils/messaging/ExtensionMessaging';
import { ClickValidator } from '@/utils/security/ClickValidator';
import { isFieldUnobstructed } from '@/utils/security/FieldObstruction';
import { copyTotpToClipboardIfEnabled } from '@/utils/TotpClipboard';

import type { ItemRef } from '@aliasvault/client/database/ItemRef';
import type { Credential } from '@aliasvault/models/vault';

/**
 * Global timestamp to track popup debounce time.
 * This is used to not show the popup again for a specific amount of time.
 * Used after autofill events to prevent spamming the popup from automatic
 * triggered browser events which can cause "focus" events to trigger.
 */
let popupDebounceTime = 0;

/**
 * ClickValidator instance for form security validation
 */
const clickValidator = ClickValidator.getInstance();

/** Items filled from the vault into this page, by their username or email (lowercase), so a submitted login is compared with its item. */
const filledFromVault = new Map<string, ItemRef>();

/**
 * The vault item that filled `username` into this page, if any.
 */
export function getFilledVaultItem(username: string): ItemRef | null {
  return filledFromVault.get(username.toLowerCase()) ?? null;
}

/**
 * Check if popup can be shown based on debounce time.
 */
export function popupDebounceTimeHasPassed() : boolean {
  if (Date.now() < popupDebounceTime) {
    return false;
  }

  return true;
}

/**
 * Hide popup for a specific amount of time.
 */
export function hidePopupFor(ms: number) : void {
  popupDebounceTime = Date.now() + ms;
}

/**
 * Validates if an element is a supported input field that can be processed for autofill.
 * This function supports regular input elements, custom elements with type attributes,
 * and custom web components that may contain shadow DOM.
 * @param element The element to validate
 * @returns An object containing validation result and the element cast as HTMLInputElement if valid
 */
export function validateInputField(element: Element | null): { isValid: boolean; inputElement?: HTMLInputElement } {
  if (!element) {
    return { isValid: false };
  }

  const textInputTypes = ['text', 'email', 'tel', 'password', 'search', 'url', 'number'];
  const elementType = element.getAttribute('type');
  const tagName = element.tagName.toLowerCase();
  const isInputElement = tagName === 'input';

  // Check if element has shadow DOM with input elements
  const elementWithShadow = element as HTMLElement & { shadowRoot?: ShadowRoot };
  const hasShadowDOMInput = elementWithShadow.shadowRoot &&
    elementWithShadow.shadowRoot.querySelector('input, textarea');

  // Check if it's a custom element that might be an input
  const isLikelyCustomInputElement = tagName.includes('-') && (
    tagName.includes('input') ||
    tagName.includes('field') ||
    tagName.includes('text') ||
    hasShadowDOMInput
  );

  // Check if it's a valid input field we should process
  const isValid = (
    // Case 1: It's an input element (with either explicit type or defaulting to "text")
    (isInputElement && (!elementType || textInputTypes.includes(elementType?.toLowerCase() ?? ''))) ||
    // Case 2: Non-input element but has valid type attribute
    (!isInputElement && elementType && textInputTypes.includes(elementType.toLowerCase())) ||
    // Case 3: It's a custom element that likely contains an input
    (isLikelyCustomInputElement)
  ) as boolean;

  return {
    isValid,
    inputElement: isValid ? (element as HTMLInputElement) : undefined
  };
}

/**
 * Fill the item the user picked in the autofill popup. Its fill data comes from the background, which also records the pick.
 *
 * @param item - The item to fill.
 * @param input - The input element that triggered the popup. Required when filling items to know which form to fill.
 * @param confirm - Ask in an extension window first, for a pick the page may have covered or hidden.
 */
export async function fillItem(item: ItemRef, input: HTMLInputElement, confirm = false): Promise<void> {
  let filled = false;
  await fillForm(input, async () => {
    const response = await sendMessage('AUTOFILL_LOGIN_GET_CREDENTIAL', { itemId: item.Id, manifestId: item.ManifestId, confirm });
    if (!response.success || !response.credential) {
      if (!response.cancelled) {
        logFailure('Failed to get autofill credential', response.error);
      }
      return null;
    }
    filled = true;
    for (const value of [response.credential.Username, response.credential.Alias?.Email]) {
      if (value) {
        filledFromVault.set(value.toLowerCase(), item);
      }
    }
    return { credential: response.credential, confirmedByUser: response.confirmedByUser === true };
  });

  // Auto-copy TOTP to clipboard if enabled and item has TOTP after autofill.
  if (filled) {
    await copyTotpToClipboardIfEnabled(item);
  }
}

/**
 * Fill the form of `input` with the credential `getCredential` resolves, which is only asked for once a form is found.
 */
async function fillForm(input: HTMLInputElement, getCredential: () => Promise<{ credential: Credential; confirmedByUser: boolean } | null>): Promise<void> {
  // Set debounce time to 300ms to prevent the popup from being shown again within 300ms because of autofill events.
  hidePopupFor(300);

  // Reset auto-lock timer when autofilling
  sendMessage('AUTO_LOCK_RESET_TIMER').catch(() => {
    // Ignore errors as background script might not be ready
  });

  const formDetector = new LoginFormDetector(document, input);
  const form = formDetector.getForm();

  if (!form) {
    // No form found, so we can't fill anything.
    return;
  }

  const fill = await getCredential();
  if (!fill) {
    return;
  }

  const formFiller = new LoginFormFiller(form, triggerInputEvents, { confirmedByUser: fill.confirmedByUser });
  await formFiller.fillFields(fill.credential);
}

/** Whether this frame is waiting for the user to pick a card. */
let cardFillPending = false;

/**
 * Ask the background to let the user pick a card in an extension window, and fill the card form of `input` with it.
 */
export async function fillCard(input: HTMLInputElement): Promise<void> {
  if (cardFillPending || !getCardFields(new CardFormDetector(document, input).getForm()).some(isFieldUnobstructed)) {
    return;
  }

  hidePopupFor(300);
  sendMessage('AUTO_LOCK_RESET_TIMER').catch(() => {
    // Ignore errors as background script might not be ready
  });

  cardFillPending = true;
  try {
    const response = await sendMessage('AUTOFILL_CARD_REQUEST');
    if (!response.success || !response.card) {
      if (!response.cancelled) {
        logFailure('Failed to get card fill data', response.error);
      }
      return;
    }

    // The page may have changed while the window was open, so the fields are looked up again.
    const form = new CardFormDetector(document, input.isConnected ? input : undefined).getForm();
    await new CardFormFiller(form, triggerInputEvents).fillFields(response.card);
  } finally {
    cardFillPending = false;
  }
}

/**
 * Fill this frame's card fields with its share of a card the user just approved from another frame of the payment form.
 */
export async function fillApprovedCard(): Promise<void> {
  const form = new CardFormDetector(document).getForm();
  if (!getCardFields(form).some(isFieldUnobstructed)) {
    return;
  }

  const response = await sendMessage('AUTOFILL_CARD_GET_APPROVED');
  if (response.success && response.card) {
    await new CardFormFiller(form, triggerInputEvents).fillFields(response.card);
  }
}

/** Whether an identity fill is running: it focuses each field it fills, which opens no popup. */
let identityFillRunning = false;

/**
 * Whether an identity fill is running, so focusing its fields opens no popup.
 */
export function isIdentityFillRunning(): boolean {
  return identityFillRunning;
}

/**
 * Fill the identity the user picked in the identity popup into the name and address form of `input`.
 *
 * @param item - The identity to fill.
 * @param input - The input element that triggered the popup.
 * @param confirm - Ask in an extension window first, for a pick the page may have covered or hidden.
 */
export async function fillIdentity(item: ItemRef, input: HTMLInputElement, confirm = false): Promise<void> {
  hidePopupFor(300);
  sendMessage('AUTO_LOCK_RESET_TIMER').catch(() => {
    // Ignore errors as background script might not be ready
  });

  const response = await sendMessage('AUTOFILL_IDENTITY_GET_FILL', { itemId: item.Id, manifestId: item.ManifestId, confirm });
  if (!response.success || !response.identity) {
    if (!response.cancelled) {
      logFailure('Failed to get identity fill data', response.error);
    }
    return;
  }

  // The page may have changed while a confirmation window was open: the fields are looked up again, and a field that is gone fills nothing.
  if (!input.isConnected) {
    return;
  }
  const form = new IdentityFormDetector(document, input).getForm();
  identityFillRunning = true;
  try {
    await new IdentityFormFiller(form, triggerInputEvents, {
      confirmedByUser: response.confirmedByUser === true,
      /** Detect the form of the input again, unless the page removed it. */
      redetect: (): IdentityFormFields | null => input.isConnected ? new IdentityFormDetector(document, input).getForm() : null,
    }).fillFields(response.identity);
  } finally {
    identityFillRunning = false;
  }
}

/**
 * Find the actual visible input element, either the element itself or a child input.
 * Certain websites use custom input element wrappers that not only contain the input but
 * also other elements like labels, icons, etc. As we want to position the icon relative to the actual
 * input, we try to find the actual input element. If there is no actual input element, we fallback
 * to the provided element.
 *
 * This method is optional, but it improves the AliasVault icon positioning on certain websites.
 *
 * @param element - The element to check.
 * @returns The actual input element to use for positioning.
 */
function findActualInput(element: HTMLElement): HTMLInputElement {
  // If it's already an input, return it
  if (element.tagName.toLowerCase() === 'input') {
    return element as HTMLInputElement;
  }

  // Try to find a visible child input in regular DOM
  const childInput = element.querySelector('input');
  if (childInput) {
    const style = window.getComputedStyle(childInput);
    if (style.display !== 'none' && style.visibility !== 'hidden') {
      return childInput;
    }
  }

  // Try to find input in shadow DOM if element has shadowRoot
  if (element.shadowRoot) {
    const shadowInput = element.shadowRoot.querySelector('input');
    if (shadowInput) {
      const style = window.getComputedStyle(shadowInput);
      if (style.display !== 'none' && style.visibility !== 'hidden') {
        return shadowInput as HTMLInputElement;
      }
    }
  }

  // Fallback to the provided element if no child input found
  return element as HTMLInputElement;
}

/**
 * Inject icon for a focused input element
 * @param input - The input element to inject icon for
 * @param container - The container element
 * @param popupTypes - The popup types that can fill the field, which a click on the icon opens (the login popup without any)
 */
export function injectIcon(input: HTMLInputElement, container: HTMLElement, popupTypes: PopupType[] = []): void {
  // Find the actual input element to use for positioning
  const actualInput = findActualInput(input);

  /*
   * Skip icon for split TOTP inputs (single-digit fields)
   * These are too narrow to show the icon nicely
   */
  if (isSplitTotpBox(actualInput)) {
    return;
  }

  const ICON_HTML = `
<div class="av-input-icon">
  <img src="data:image/svg+xml;base64,${btoa(LOGO_MARK_SVG)}" />
</div>
`;

  // Generate unique ID if input doesn't have one
  if (!actualInput.id) {
    actualInput.id = `aliasvault-input-${Math.random().toString(36).substring(2, 11)}`;
  }

  placeUiForInput(actualInput, container);

  // Create an overlay container at document level if it doesn't exist
  let overlayContainer = container.querySelector('#aliasvault-overlay-container');
  if (!overlayContainer) {
    overlayContainer = document.createElement('div') as HTMLElement;
    overlayContainer.id = 'aliasvault-overlay-container';
    overlayContainer.className = 'av-overlay-container';
    container.appendChild(overlayContainer);
  }

  // Create the icon element from the HTML template
  const iconContainer = document.createElement('div');
  iconContainer.innerHTML = ICON_HTML;
  const icon = iconContainer.firstElementChild as HTMLElement;
  icon.setAttribute('data-icon-for', actualInput.id);

  // Enable pointer events just for the icon
  icon.style.pointerEvents = 'auto';

  /**
   * Update position of the icon.
   * Positions icon relative to right edge, moving it left by any existing padding.
   */
  const updateIconPosition = () : void => {
    const rect = actualInput.getBoundingClientRect();
    const computedStyle = window.getComputedStyle(actualInput);
    const paddingRight = parseInt(computedStyle.paddingLeft + computedStyle.paddingRight);

    // Default offset is 32px, add any padding to move it further left
    const rightOffset = 24 + paddingRight;

    icon.style.position = 'fixed';
    icon.style.top = `${rect.top + (rect.height - 24) / 2}px`;
    icon.style.left = `${(rect.left + rect.width) - rightOffset}px`;
  };

  // Update position initially and on relevant events
  updateIconPosition();
  window.addEventListener('scroll', updateIconPosition, true);
  window.addEventListener('resize', updateIconPosition);

  /*
   * Prevent mousedown from propagating to document to avoid triggering
   * the "click outside" handler that would close the popup immediately.
   */
  icon.addEventListener('mousedown', (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  });

  // Add click event to trigger the autofill popup and refocus the input
  icon.addEventListener('click', async (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    // Validate the click for security
    if (!await clickValidator.validateClick(e)) {
      console.warn('[AliasVault Security] Blocked autofill popup opening due to security validation failure');
      return;
    }

    setTimeout(() => actualInput.focus(), 0);

    // A card is picked in a separate extension window, which also asks to unlock a locked vault.
    if (popupTypes[0] === 'card') {
      void fillCard(actualInput);
      return;
    }

    /*
     * Toggle the popup: if it's already open, close it; otherwise open it.
     * Check if popup exists in the container.
     */
    const existingPopup = container.querySelector('#aliasvault-credential-popup');
    if (existingPopup) {
      // Popup is open, close it
      removeExistingPopup(container);
    } else {
      /*
       * Open the appropriate popup based on field type.
       * Pass forceShow=true since this is a manual user action (icon click).
       */
      if (popupTypes[0] === 'totp') {
        openTotpAutofillPopup(actualInput, container, true);
      } else {
        openListAutofillPopup(actualInput, container, popupTypes, true);
      }
    }
  });

  // Append the icon to the overlay container
  overlayContainer.appendChild(icon);

  // Fade in the icon
  requestAnimationFrame(() => {
    icon.style.opacity = '1';
  });

  /**
   * Remove the icon when the input loses focus.
   */
  const handleBlur = (): void => {
    icon.style.opacity = '0';
    setTimeout(() => {
      icon.remove();
      actualInput.removeEventListener('blur', handleBlur);
      actualInput.removeEventListener('keydown', handleKeyPress);
      window.removeEventListener('scroll', updateIconPosition, true);
      window.removeEventListener('resize', updateIconPosition);
      mutationObserver.disconnect();
      resizeObserver.disconnect();

      // Remove overlay container if it's empty
      if (!overlayContainer.children.length) {
        overlayContainer.remove();
      }
    }, 200);
  };

  /**
   * Handle key press to dismiss icon.
   */
  const handleKeyPress = (e: KeyboardEvent): void => {
    // Dismiss on Enter, Escape, or Tab.
    if (e.key === 'Enter' || e.key === 'Escape' || e.key === 'Tab') {
      handleBlur();
    }
  };

  actualInput.addEventListener('blur', handleBlur);
  actualInput.addEventListener('keydown', handleKeyPress);

  /**
   * Listen for visibility changes to the field.
   */
  const isFieldVisible = () : boolean => {
    if (!actualInput.isConnected) {
      return false;
    }
    const rect = actualInput.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      return false;
    }
    const style = window.getComputedStyle(actualInput);
    if (style.display === 'none' || style.visibility === 'hidden') {
      return false;
    }
    return true;
  };

  let visibilityCheckScheduled = false;

  /**
   * Schedule a visibility check for the field.
   */
  const scheduleVisibilityCheck = () : void => {
    if (visibilityCheckScheduled) {
      return;
    }
    visibilityCheckScheduled = true;
    requestAnimationFrame(() => {
      visibilityCheckScheduled = false;
      if (!isFieldVisible()) {
        removeExistingPopup(container);
        handleBlur();
      }
    });
  };

  const mutationObserver = new MutationObserver(scheduleVisibilityCheck);
  mutationObserver.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['style', 'class', 'hidden'],
  });

  const resizeObserver = new ResizeObserver(scheduleVisibilityCheck);
  resizeObserver.observe(actualInput);
}

/**
 * Fill TOTP code into the input field.
 * Generates the code via background script and fills it.
 *
 * @param item - The item to generate the TOTP code for, named by its manifest and id.
 * @param input - The input element to fill the TOTP code into.
 * @param confirm - Ask in an extension window first, for a pick the page may have covered or hidden.
 */
export async function fillTotpCode(item: ItemRef, input: HTMLInputElement, confirm = false): Promise<void> {
  // Set debounce time to 300ms to prevent the popup from being shown again within 300ms because of autofill events.
  hidePopupFor(300);

  // Reset auto-lock timer when autofilling
  sendMessage('AUTO_LOCK_RESET_TIMER').catch(() => {
    // Ignore errors as background script might not be ready
  });

  // Generate TOTP code via background, which also records the pick
  const response = await sendMessage('AUTOFILL_TOTP_GENERATE_CODE', { itemId: item.Id, manifestId: item.ManifestId, autofill: true, confirm });

  if (!response.success || !response.code) {
    if (!response.cancelled) {
      logFailure('Failed to generate TOTP code', response.error);
    }
    return;
  }

  // Split code forms (one box per digit) get one character per box.
  const splitInputs = findSplitTotpInputs(input, response.code.length);
  if (splitInputs) {
    splitInputs.forEach((box, index) => fillSplitTotpBox(box, response.code![index]));
    return;
  }

  // Fill the TOTP field
  input.value = response.code;

  // Trigger input events for form validation
  triggerInputEvents(input);
}

/**
 * Fill one box of a split TOTP form.
 */
function fillSplitTotpBox(box: HTMLInputElement, char: string): void {
  box.dispatchEvent(new KeyboardEvent('keydown', { key: char, bubbles: true }));
  box.value = char;
  triggerInputEvents(box);
  box.dispatchEvent(new KeyboardEvent('keyup', { key: char, bubbles: true }));
}

/**
 * Trigger input events for an element to trigger form validation
 * which some websites require before the "continue" button is enabled.
 */
function triggerInputEvents(element: HTMLInputElement | HTMLSelectElement, animate: boolean = true) : void {
  // Add keyframe animation if animation is requested
  if (animate) {
    // Create an overlay div that will show the highlight effect
    const overlay = document.createElement('div');

    /**
     * Update position of the overlay.
     */
    const updatePosition = () : void => {
      const rect = element.getBoundingClientRect();
      overlay.style.cssText = `
        position: fixed;
        z-index: 999999991;
        pointer-events: none;
        top: ${rect.top}px;
        left: ${rect.left}px;
        width: ${rect.width}px;
        height: ${rect.height}px;
        background-color: rgba(244, 149, 65, 0.3);
        border-radius: ${getComputedStyle(element).borderRadius};
      `;
    };

    updatePosition();

    // Add scroll event listener
    window.addEventListener('scroll', updatePosition);

    // Add the overlay to the document body
    document.body.appendChild(overlay);
    overlay.animate([{ opacity: 1, transform: 'scale(1.02)' }, { opacity: 0, transform: 'scale(1)' }], { duration: 1400, easing: 'ease-out', fill: 'forwards' });

    // Remove overlay and cleanup after animation
    setTimeout(() => {
      window.removeEventListener('scroll', updatePosition);
      overlay.remove();
    }, 1400);
  }

  // Trigger events; the input event crosses shadow roots like a typed one, so a page that listens above a web component sees it.
  element.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));

  if (element.type === 'radio') {
    element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  }
}
