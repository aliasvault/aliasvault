import { isSameItem, scopedKey } from '@aliasvault/client/database/ItemRef';
import { getTotpRemainingSeconds } from '@aliasvault/client/items/TotpUtility';
import { createUiIconElement, ItemTypeIconSvgs, uiIconSvg, type ItemTypeIconKey } from '@aliasvault/models/icons';
import { ItemTypes, type ItemType } from '@aliasvault/models/vault';

import { fillIdentity, fillItem, fillTotpCode } from '@/entrypoints/contentScript/Form';

import { DEFAULT_POPUP_TYPE, type PopupType } from '@/utils/autofill/PopupTypes';
import { sendMessage, type TotpCodePreview } from '@/utils/messaging/ExtensionMessaging';
import { ClickValidator } from '@/utils/security/ClickValidator';
import { ServiceDetectionUtility } from '@/utils/serviceDetection/ServiceDetectionUtility';
import type { AutofillItemSummary } from '@/utils/types/messaging/ItemsResponse';

import { t } from '@/i18n/StandaloneI18n';

import { getCurrentAutofillFrameUrl } from './AutofillFrameUrl';
import { completeConditionalWithPasskey, getConditionalPasskeyOptions, hasPendingConditionalRequest } from './ConditionalPasskey';
import { placeUiForInput } from './TopLayer';

import type { ItemRef } from '@aliasvault/client/database/ItemRef';

/**
 * The input element the autofill popup was most recently shown for. Used as a fallback fill
 * target when a credential is created in the full popup window and filled back into the page.
 */
let lastAutofillInput: HTMLInputElement | null = null;

/**
 * Get the input element the autofill popup was most recently shown for (may be null).
 */
export function getLastAutofillInput(): HTMLInputElement | null {
  return lastAutofillInput;
}

/**
 * How long after the user clicked a "vault locked" popup an unlock still reopens the autofill popup.
 */
const UNLOCK_RESUME_WINDOW_MS = 5 * 60 * 1000;

/**
 * The field whose "vault locked" popup the user clicked, to reopen its autofill popup once the vault is unlocked.
 */
let pendingUnlockResume: { input: HTMLInputElement; popupType: PopupType; expiresAt: number } | null = null;

/**
 * Take the field to reopen the autofill popup for after an unlock, or null when there is none (or it is gone).
 */
export function consumeUnlockResume(): { input: HTMLInputElement; popupType: PopupType } | null {
  const resume = pendingUnlockResume;
  pendingUnlockResume = null;
  if (!resume || Date.now() > resume.expiresAt || isAnchorGone(resume.input)) {
    return null;
  }
  return resume;
}

/*
 * Dimensions of the create-credential popup window (must match browser.windows.create in the
 * background's handleOpenPopupCreateCredential), used to keep it fully on-screen when positioning.
 */
const CREATE_POPUP_WIDTH = 400;
const CREATE_POPUP_HEIGHT = 600;

/**
 * Compute an on-screen top-left position for the create-credential window from a click event, so it
 * opens centered on where the user clicked rather than in the screen corner. Returns null when no
 * pointer position is available (e.g. keyboard activation), letting the browser pick a default.
 */
function getCreatePopupPosition(e: Event): { left: number; top: number } | null {
  const mouse = e as MouseEvent;
  if (!mouse.screenX && !mouse.screenY) {
    return null;
  }

  // availLeft/availTop are non-standard but widely supported; fall back to 0 when absent.
  const screenInfo = window.screen as Screen & { availLeft?: number; availTop?: number };
  const availLeft = screenInfo.availLeft ?? 0;
  const availTop = screenInfo.availTop ?? 0;

  // Center the window on the cursor, then clamp so the whole window stays within the screen.
  const left = Math.max(availLeft, Math.min(mouse.screenX - CREATE_POPUP_WIDTH / 2, availLeft + screenInfo.availWidth - CREATE_POPUP_WIDTH));
  const top = Math.max(availTop, Math.min(mouse.screenY - CREATE_POPUP_HEIGHT / 2, availTop + screenInfo.availHeight - CREATE_POPUP_HEIGHT));

  return { left: Math.round(left), top: Math.round(top) };
}

/**
 * WeakMap to store event listeners for popup containers
 */
let popupListeners = new WeakMap<HTMLElement, EventListener>();

/**
 * Global ClickValidator instance for content script security
 */
const clickValidator = ClickValidator.getInstance();

/**
 * Active TOTP update interval ID for cleanup
 */
let totpUpdateIntervalId: ReturnType<typeof setInterval> | null = null;

/**
 * Cleanup TOTP update interval
 */
function cleanupTotpInterval(): void {
  if (totpUpdateIntervalId !== null) {
    clearInterval(totpUpdateIntervalId);
    totpUpdateIntervalId = null;
  }
}

/**
 * Format a TOTP code with a space in the middle.
 */
function formatTotpCode(code: string): string {
  const half = code.length % 2 === 0 ? code.length / 2 : 3;
  return `${code.slice(0, half)} ${code.slice(half)}`;
}

/**
 * The TOTP time step the current moment falls in for `period`; once it changes, the previewed codes are stale.
 */
function totpTimeStep(period: number): number {
  return Math.floor(Date.now() / 1000 / period);
}

/**
 * Check if an outside-click event originated from AliasVault UI controls.
 */
function isClickInsidePopupUi(event: MouseEvent, popup: Element, input: HTMLInputElement): boolean {
  const eventPath = event.composedPath();

  if (eventPath.includes(popup) || eventPath.includes(input)) {
    return true;
  }

  if (eventPath.some((pathTarget) => pathTarget instanceof Element && pathTarget.closest('.av-input-icon') !== null)) {
    return true;
  }

  const rootNode = popup.getRootNode();
  if (rootNode instanceof ShadowRoot && (event.target === rootNode.host || eventPath.includes(rootNode.host))) {
    return true;
  }

  return false;
}

/**
 * Whether the input a popup would anchor to has left the page or is hidden. Its rect is then all zeros,
 * which would place the popup in the top-left corner (e.g. a SPA unmounting a form mid-navigation).
 */
function isAnchorGone(input: HTMLInputElement): boolean {
  return !input.isConnected || input.getClientRects().length === 0;
}

/**
 * Open (or refresh) the autofill popup including check if vault is locked.
 * @param input - The input element that triggered the popup
 * @param container - The container element
 * @param forceShow - If true, always show the popup even if dismissed (for manual icon clicks)
 */
export function openLoginAutofillPopup(input: HTMLInputElement, container: HTMLElement, forceShow: boolean = false) : void {
  if (isAnchorGone(input)) {
    return;
  }

  createLoadingPopup(input, '', container);

  /**
   * Handle the Enter key.
   */
  const handleEnterKey = (e: KeyboardEvent) : void => {
    if (e.key === 'Enter') {
      removeExistingPopup(container);
      // Remove the event listener to clean up
      document.body.removeEventListener('keydown', handleEnterKey);
    }
  };

  document.addEventListener('keydown', handleEnterKey);

  (async () : Promise<void> => {
    // The background matches on the sender's own frame URL.
    if (!getCurrentAutofillFrameUrl()) {
      removeExistingPopup(container);
      document.removeEventListener('keydown', handleEnterKey);
      return;
    }

    // Load autofill matching mode setting to send to background for filtering
    const { matchingMode } = await sendMessage('CONTENT_GET_SETTINGS');

    const response = await sendMessage('AUTOFILL_LOGIN_GET_FILTERED_ITEMS', {
      pageTitle: document.title,
      matchingMode: matchingMode,
      includeRecentlySelected: true // Enable for multi-step login autofill
    });

    if (response.success) {
      await createLoginAutofillPopup(input, response.items, container, response.recentlySelected);
    } else {
      // Check if the user has dismissed the vault locked popup (only for auto-show, not manual clicks)
      if (!forceShow) {
        const { vaultLockedDismissUntil: dismissUntil } = await sendMessage('CONTENT_GET_SETTINGS');
        if (dismissUntil && Date.now() < dismissUntil) {
          // User has dismissed the popup, don't show it again
          removeExistingPopup(container);
          return;
        }
      }

      await createVaultLockedPopup(input, container);
    }
  })();
}

/**
 * Open (or refresh) the TOTP autofill popup for 2FA code fields.
 * Shows only items that have TOTP codes stored.
 * @param input - The input element that triggered the popup
 * @param container - The container element
 * @param forceShow - If true, always show the popup even if dismissed (for manual icon clicks)
 */
export function openTotpAutofillPopup(input: HTMLInputElement, container: HTMLElement, forceShow: boolean = false) : void {
  if (isAnchorGone(input)) {
    return;
  }

  createLoadingPopup(input, '', container);

  /**
   * Handle the Enter key.
   */
  const handleEnterKey = (e: KeyboardEvent) : void => {
    if (e.key === 'Enter') {
      removeExistingPopup(container);
      document.body.removeEventListener('keydown', handleEnterKey);
    }
  };

  document.addEventListener('keydown', handleEnterKey);

  (async () : Promise<void> => {
    // The background matches on the sender's own frame URL.
    if (!getCurrentAutofillFrameUrl()) {
      removeExistingPopup(container);
      document.removeEventListener('keydown', handleEnterKey);
      return;
    }

    const { matchingMode } = await sendMessage('CONTENT_GET_SETTINGS');

    const response = await sendMessage('AUTOFILL_TOTP_GET_ITEMS', {
      pageTitle: document.title,
      matchingMode: matchingMode
    });

    if (response.success) {
      await createTotpAutofillPopup(input, response.items, container, response.recentlySelected);
    } else {
      // Check if the user has dismissed the vault locked popup (only for auto-show, not manual clicks)
      if (!forceShow) {
        const { vaultLockedDismissUntil: dismissUntil } = await sendMessage('CONTENT_GET_SETTINGS');
        if (dismissUntil && Date.now() < dismissUntil) {
          // User has dismissed the popup, don't show it again
          removeExistingPopup(container);
          return;
        }
      }

      await createVaultLockedPopup(input, container, 'totp');
    }
  })();
}

/**
 * Open the identity autofill popup for a name or address field, or the "vault locked" popup when the vault is locked.
 * @param input - The input element that triggered the popup
 * @param container - The container element
 * @param forceShow - If true, always show the popup even if dismissed (for manual icon clicks)
 */
export function openIdentityAutofillPopup(input: HTMLInputElement, container: HTMLElement, forceShow: boolean = false) : void {
  if (isAnchorGone(input)) {
    return;
  }

  createLoadingPopup(input, '', container);

  /**
   * Handle the Enter key.
   */
  const handleEnterKey = (e: KeyboardEvent) : void => {
    if (e.key === 'Enter') {
      removeExistingPopup(container);
      document.removeEventListener('keydown', handleEnterKey);
    }
  };

  document.addEventListener('keydown', handleEnterKey);

  (async () : Promise<void> => {
    // The background only hands an identity to a frame with a URL of its own.
    if (!getCurrentAutofillFrameUrl()) {
      removeExistingPopup(container);
      return;
    }

    /*
     * A name field is also filled by an alias of this website, so the aliases that match the page are listed next to the
     * identities, unless login autofill is turned off.
     */
    const { matchingMode, credentialPopupEnabled } = await sendMessage('CONTENT_GET_SETTINGS');
    const [response, aliasResponse] = await Promise.all([
      sendMessage('AUTOFILL_IDENTITY_GET_ITEMS'),
      credentialPopupEnabled
        ? sendMessage('AUTOFILL_LOGIN_GET_FILTERED_ITEMS', { pageTitle: document.title, matchingMode, includeRecentlySelected: true, onlyItemsWithAliasName: true })
        : null,
    ]);

    if (response.success) {
      const aliases = aliasResponse?.success ? aliasResponse.items ?? [] : [];
      await createIdentityAutofillPopup(input, response.items ?? [], aliases, container, aliasResponse?.recentlySelected);
    } else {
      // Check if the user has dismissed the vault locked popup (only for auto-show, not manual clicks)
      if (!forceShow) {
        const { vaultLockedDismissUntil: dismissUntil } = await sendMessage('CONTENT_GET_SETTINGS');
        if (dismissUntil && Date.now() < dismissUntil) {
          removeExistingPopup(container);
          return;
        }
      }

      await createVaultLockedPopup(input, container, 'identity');
    }
  })();
}

/**
 * Create the identity autofill popup: the list of identities to fill the form of `input` with. The list shows names only,
 * the values of an identity stay in the background until the user picks it. When aliases of this website can fill the name
 * fields too, they come first and the identities sit behind a second tab; picking an alias fills the form like the standard login popup does.
 */
async function createIdentityAutofillPopup(input: HTMLInputElement, identities: AutofillItemSummary[], aliases: AutofillItemSummary[], rootContainer: HTMLElement, recentlySelected?: ItemRef | null) : Promise<void> {
  // Remember the input so an identity created in the full popup window can be filled back here.
  lastAutofillInput = input;

  const newText = await t('content.new');
  const searchPlaceholder = await t('items.searchPlaceholder');
  const noMatchesText = await t('content.noMatchesFound');
  const hideFor1HourText = await t('content.hideFor1Hour');
  const hidePermanentlyText = await t('content.hidePermanently');
  const aliasText = await t('common.alias');
  const identityText = await t('itemTypes.identity.title');

  if (isAnchorGone(input)) {
    removeExistingPopup(rootContainer);
    return;
  }

  const popup = createBasePopup(input, rootContainer);

  const itemList = document.createElement('div');
  itemList.id = 'aliasvault-credential-list';
  itemList.className = 'av-credential-list';
  popup.appendChild(itemList);

  const searchInput = createSearchInput(searchPlaceholder);
  let showingAliases = aliases.length > 0;

  /**
   * Show the aliases or the identities, narrowed down to the search term. Every item is already loaded, so the search filters in place.
   */
  const showItems = (): void => {
    const searchTerm = searchInput.value.trim().toLowerCase();
    const shown = (showingAliases ? aliases : identities).filter(item => `${item.Name} ${item.Details}`.toLowerCase().includes(searchTerm));
    const elements = showingAliases
      ? createItemList(shown, input, rootContainer, noMatchesText, recentlySelected)
      : createItemList(shown, input, rootContainer, noMatchesText, null, fillIdentity);
    itemList.replaceChildren(...elements);
  };
  searchInput.addEventListener('input', showItems);

  // With both aliases and identities to pick from, a pill nav at the top switches between them.
  if (aliases.length > 0 && identities.length > 0) {
    const pillNav = document.createElement('div');
    pillNav.className = 'av-pill-nav';
    const aliasesPill = createViewSwitchPill(`${aliasText} (${aliases.length})`);
    const identitiesPill = createViewSwitchPill(`${identityText} (${identities.length})`);
    pillNav.appendChild(aliasesPill);
    pillNav.appendChild(identitiesPill);
    popup.insertBefore(pillNav, itemList);

    /**
     * Highlight the pill of the current view.
     */
    const applyView = (): void => {
      aliasesPill.classList.toggle('av-pill-active', showingAliases);
      identitiesPill.classList.toggle('av-pill-active', !showingAliases);
    };

    for (const [pill, selectsAliases] of [[aliasesPill, true], [identitiesPill, false]] as const) {
      pill.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      pill.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        showingAliases = selectsAliases;
        applyView();
        showItems();
      });
    }
    applyView();
  }

  showItems();

  const divider = document.createElement('div');
  divider.className = 'av-divider';
  popup.appendChild(divider);

  // The same action row as the login popup: search, new and close.
  const actionContainer = document.createElement('div');
  actionContainer.className = 'av-action-container';
  actionContainer.appendChild(searchInput);
  actionContainer.appendChild(createNewItemButton(input, rootContainer, newText, ItemTypes.Identity));
  actionContainer.appendChild(createCloseButton(popup, rootContainer, hideFor1HourText, hidePermanentlyText));
  popup.appendChild(actionContainer);

  /**
   * Handle clicking outside the popup.
   */
  const handleClickOutside = (event: MouseEvent) : void => {
    const popupElement = rootContainer.querySelector('#aliasvault-credential-popup');
    if (!popupElement) {
      document.removeEventListener('mousedown', handleClickOutside);
      return;
    }

    if (!isClickInsidePopupUi(event, popupElement, input)) {
      removeExistingPopup(rootContainer);
    }
  };

  document.addEventListener('mousedown', handleClickOutside);
}

/**
 * Create TOTP autofill popup showing items with 2FA codes.
 * Matches the styling of the regular autofill popup.
 */
async function createTotpAutofillPopup(input: HTMLInputElement, items: AutofillItemSummary[] | undefined, rootContainer: HTMLElement, recentlySelected?: ItemRef | null) : Promise<void> {
  const searchPlaceholder = await t('items.searchPlaceholder');
  const hideFor1HourText = await t('content.hideFor1Hour');
  const hidePermanentlyText = await t('content.hidePermanently');
  const noTotpItemsText = await t('content.noTotpItemsFound');

  if (isAnchorGone(input)) {
    removeExistingPopup(rootContainer);
    return;
  }

  const popup = createBasePopup(input, rootContainer);

  // Create credential list container with ID
  const credentialList = document.createElement('div');
  credentialList.id = 'aliasvault-credential-list';
  credentialList.className = 'av-credential-list';
  popup.appendChild(credentialList);

  // Add initial items
  if (!items) {
    items = [];
  }

  updateTotpAutofillPopupContent(items, credentialList, input, rootContainer, noTotpItemsText, recentlySelected);

  // Add divider
  const divider = document.createElement('div');
  divider.className = 'av-divider';
  popup.appendChild(divider);

  // Add action buttons container (matches regular autofill popup)
  const actionContainer = document.createElement('div');
  actionContainer.className = 'av-action-container';

  // Create search input with native placeholder
  const searchInput = createSearchInput(searchPlaceholder);

  // Handle search input - search only TOTP items
  let searchTimeout: NodeJS.Timeout | null = null;
  searchInput.addEventListener('input', async () => {
    if (searchTimeout) {
      clearTimeout(searchTimeout);
    }

    const searchTerm = searchInput.value.trim();

    if (searchTerm === '') {
      // If search is empty, show the initially URL-filtered items
      updateTotpAutofillPopupContent(items, credentialList, input, rootContainer, noTotpItemsText, recentlySelected);
    } else {
      // Search in TOTP items only
      const response = await sendMessage('AUTOFILL_TOTP_SEARCH_ITEMS', {
        searchTerm: searchTerm
      });

      if (response.success && response.items) {
        // Search results don't carry prioritization, so don't highlight any item
        updateTotpAutofillPopupContent(response.items, credentialList, input, rootContainer, noTotpItemsText);
      } else {
        // On error, fallback to showing initial filtered items
        updateTotpAutofillPopupContent(items, credentialList, input, rootContainer, noTotpItemsText, recentlySelected);
      }
    }
  });

  const closeButton = createCloseButton(popup, rootContainer, hideFor1HourText, hidePermanentlyText);

  actionContainer.appendChild(searchInput);
  actionContainer.appendChild(closeButton);
  popup.appendChild(actionContainer);

  /**
   * Handle clicking outside the popup.
   */
  const handleClickOutside = (event: MouseEvent) : void => {
    const popupElement = rootContainer.querySelector('#aliasvault-credential-popup');
    // If popup doesn't exist, remove the listener
    if (!popupElement) {
      document.removeEventListener('mousedown', handleClickOutside);
      return;
    }

    // Check if the click is outside the popup and outside the input/icon UI.
    if (!isClickInsidePopupUi(event, popupElement, input)) {
      removeExistingPopup(rootContainer);
    }
  };

  // Add the event listener for clicking outside
  document.addEventListener('mousedown', handleClickOutside);
  rootContainer.appendChild(popup);
}

/**
 * Update the TOTP item list content in the popup with live code preview.
 *
 * @param items - The items to display.
 * @param itemList - The item list element.
 * @param input - The input element that triggered the popup.
 * @param rootContainer - The root container element.
 * @param noMatchesText - Text to show when no items match.
 */
function updateTotpAutofillPopupContent(items: AutofillItemSummary[], itemList: HTMLElement | null, input: HTMLInputElement, rootContainer: HTMLElement, noMatchesText?: string, recentlySelected?: ItemRef | null) : void {
  if (!itemList) {
    itemList = document.getElementById('aliasvault-credential-list') as HTMLElement;
  }

  if (!itemList) {
    return;
  }

  // Cleanup any existing interval before creating new items
  cleanupTotpInterval();

  // Clear existing content
  itemList.innerHTML = '';

  if (items.length === 0) {
    const noMatches = document.createElement('div');
    noMatches.className = 'av-no-matches';
    noMatches.textContent = noMatchesText || 'No credentials with 2FA codes found';
    itemList.appendChild(noMatches);
    return;
  }

  // Fetch the current codes from the background (the secrets never reach the page) and create items with live codes
  (async (): Promise<void> => {
    const refs: ItemRef[] = items.map(item => ({ Id: item.Id, ManifestId: item.ManifestId }));
    let codes: Record<string, TotpCodePreview> = {};
    let fetchedSteps: Record<string, number> = {};

    /**
     * Fetch the codes for all listed items, remembering the time step each was fetched in.
     */
    const fetchCodes = async (): Promise<void> => {
      const startedAt = Date.now();
      const response = await sendMessage('AUTOFILL_TOTP_GET_CODES', { items: refs });
      codes = response.success && response.codes ? response.codes : {};
      fetchedSteps = Object.fromEntries(Object.entries(codes).map(([key, preview]) => [key, Math.floor(startedAt / 1000 / preview.Period)]));
    };

    await fetchCodes();
    const hasCodes = Object.keys(codes).length > 0;

    // Create items (with live codes if available, static otherwise)
    const codeElements: Map<string, { codeSpan: HTMLSpanElement; pieChart: SVGPathElement }> = new Map();

    items.forEach(item => {
      const preview = codes[scopedKey(item.ManifestId, item.Id)];
      const isRecentlySelected = recentlySelected != null && isSameItem(item, recentlySelected);
      const itemElement = createTotpItem(item, preview, input, rootContainer, hasCodes ? codeElements : undefined, isRecentlySelected);
      itemList!.appendChild(itemElement);
    });

    // Set up live updates only if we have codes
    if (hasCodes) {
      updateTotpCodes(codeElements, codes);

      // Update the countdown every second, and fetch new codes once a period rolls over
      let refreshing = false;
      const intervalId = setInterval(async () => {
        if (!itemList!.isConnected) {
          clearInterval(intervalId);
          return;
        }
        if (!refreshing && Object.entries(codes).some(([key, preview]) => totpTimeStep(preview.Period) !== fetchedSteps[key])) {
          refreshing = true;
          await fetchCodes();
          refreshing = false;
        }
        updateTotpCodes(codeElements, codes);
      }, 1000);
      totpUpdateIntervalId = intervalId;
    }
  })();
}

/**
 * Create SVG path for a pie slice starting from top, going counter-clockwise.
 * @param cx - Center X
 * @param cy - Center Y
 * @param r - Radius
 * @param fraction - Fraction of the pie to show (0 to 1)
 */
function createPieSlicePath(cx: number, cy: number, r: number, fraction: number): string {
  if (fraction <= 0) {
    return '';
  }
  if (fraction >= 1) {
    return `M ${cx},${cy} m 0,-${r} a ${r},${r} 0 1,0 0,${r * 2} a ${r},${r} 0 1,0 0,-${r * 2} Z`;
  }

  const angle = fraction * 2 * Math.PI;
  // Start from top (12 o'clock position)
  const startX = cx;
  const startY = cy - r;
  // End point going counter-clockwise
  const endX = cx - r * Math.sin(angle);
  const endY = cy - r * Math.cos(angle);
  // Large arc flag: 1 if angle > 180 degrees
  const largeArc = fraction > 0.5 ? 1 : 0;

  return `M ${cx},${cy} L ${startX},${startY} A ${r},${r} 0 ${largeArc},0 ${endX},${endY} Z`;
}

/**
 * Update TOTP codes and pie chart countdown for all items.
 */
function updateTotpCodes(
  codeElements: Map<string, { codeSpan: HTMLSpanElement; pieChart: SVGPathElement }>,
  codes: Record<string, TotpCodePreview>
): void {
  codeElements.forEach((elements, itemKey) => {
    const preview = codes[itemKey];
    if (!preview) {
      return;
    }
    elements.codeSpan.textContent = formatTotpCode(preview.Code);
    // Each code counts down over its own period, so the pie is computed per item rather than once.
    elements.pieChart.setAttribute('d', createPieSlicePath(6, 6, 5, getTotpRemainingSeconds(preview) / preview.Period));
  });
}

/**
 * Create a TOTP item element.
 * If a code preview is provided, shows the live code with pie chart countdown.
 * Otherwise shows a static "000 000" placeholder.
 */
function createTotpItem(
  item: AutofillItemSummary,
  preview: TotpCodePreview | undefined,
  input: HTMLInputElement,
  rootContainer: HTMLElement,
  codeElements?: Map<string, { codeSpan: HTMLSpanElement; pieChart: SVGPathElement }>,
  isRecentlySelected: boolean = false
): HTMLElement {
  const itemElement = document.createElement('div');
  itemElement.className = 'av-credential-item';

  // Create container for item info (logo + name)
  const itemInfo = document.createElement('div');
  itemInfo.className = 'av-credential-info';

  itemInfo.appendChild(createLogoContainer(item.LogoSrc, item.TypeIcon));

  const itemTextContainer = document.createElement('div');
  itemTextContainer.className = 'av-credential-text';

  // Service name (primary text) with optional "recently used" indicator
  const serviceName = document.createElement('div');
  serviceName.className = 'av-service-name';

  if (isRecentlySelected) {
    const serviceNameContainer = document.createElement('div');
    serviceNameContainer.style.display = 'flex';
    serviceNameContainer.style.alignItems = 'center';
    serviceNameContainer.style.gap = '4px';

    const serviceNameText = document.createElement('span');
    serviceNameText.textContent = item.Name || '';
    serviceNameContainer.appendChild(serviceNameText);
    serviceNameContainer.appendChild(createRecentlySelectedIcon());

    serviceName.appendChild(serviceNameContainer);
  } else {
    serviceName.textContent = item.Name || '';
  }

  // TOTP code display beneath title (like username in normal credentials)
  const detailsContainer = document.createElement('div');
  detailsContainer.className = 'av-service-details';
  detailsContainer.style.display = 'flex';
  detailsContainer.style.alignItems = 'center';
  detailsContainer.style.gap = '6px';

  // TOTP code span - show generated code or static placeholder
  const codeSpan = document.createElement('span');
  codeSpan.textContent = preview ? formatTotpCode(preview.Code) : '000 000';

  // Pie chart countdown - blue pie that shrinks clockwise from top
  const fraction = preview ? getTotpRemainingSeconds(preview) / preview.Period : 1; // Static shows full pie

  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.style.flexShrink = '0';

  // Blue pie slice that shrinks clockwise from top (like a clock)
  const pieChart = document.createElementNS(svgNS, 'path');
  pieChart.setAttribute('fill', preview ? '#3b82f6' : '#9ca3af'); // Gray for static
  pieChart.setAttribute('d', createPieSlicePath(6, 6, 5, fraction));

  svg.appendChild(pieChart);

  detailsContainer.appendChild(codeSpan);
  detailsContainer.appendChild(svg);

  itemTextContainer.appendChild(serviceName);
  itemTextContainer.appendChild(detailsContainer);
  itemInfo.appendChild(itemTextContainer);

  // Store references for live updates (only if a code exists and codeElements provided)
  if (preview && codeElements) {
    codeElements.set(scopedKey(item.ManifestId, item.Id), { codeSpan, pieChart });
  }

  itemElement.appendChild(itemInfo);
  itemElement.appendChild(createPopoutIcon(item, rootContainer));

  /**
   * Fill the picked item's TOTP code; `confirm` has the background ask in an extension window first.
   * The popup is removed without waiting for the fill, so the click after mouseup cannot pick again while the window is open.
   */
  const pickItem = (confirm: boolean): void => {
    void fillTotpCode(item, input, confirm);
    removeExistingPopup(rootContainer);
  };
  addReliableClickHandler(itemInfo, () => pickItem(false), () => pickItem(true));

  return itemElement;
}

/**
 * Create basic popup with default style.
 */
export function createBasePopup(input: HTMLInputElement, rootContainer: HTMLElement) : HTMLElement {
  // Remove existing popup and its event listeners
  removeExistingPopup(rootContainer);

  placeUiForInput(input, rootContainer);

  const popup = document.createElement('div');
  popup.id = 'aliasvault-credential-popup';
  popup.className = 'av-popup';

  // Get position of the input field relative to the viewport
  const inputRect = input.getBoundingClientRect();

  // Get position of the root container relative to the viewport
  const rootContainerRect = rootContainer.getBoundingClientRect();

  /*
   * Calculate the position relative to the root container.
   * The shadow container should be fixed at top:0, left:0, so we can use
   * viewport-relative coordinates directly.
   *
   * If the rootContainer is unexpectedly positioned due to client-side
   * modifications like ad-blockers, fall back to using
   * fixed positioning relative to viewport.
   */
  let relativeTop = inputRect.bottom - rootContainerRect.top;
  let relativeLeft = inputRect.left - rootContainerRect.left;
  let useFixedPositioning = false;

  // If the container is not at top-left (within tolerance), use fixed positioning
  if (Math.abs(rootContainerRect.top) > 10 || Math.abs(rootContainerRect.left) > 10) {
    useFixedPositioning = true;
    relativeTop = inputRect.bottom;
    relativeLeft = inputRect.left;
  }

  // Set the position
  popup.style.position = useFixedPositioning ? 'fixed' : 'absolute';
  popup.style.top = `${relativeTop}px`;
  popup.style.left = `${relativeLeft}px`;

  // Append popup to the root container
  rootContainer.appendChild(popup);

  /*
   * Some websites embed the login form inside an iframe. We constrain the popup to 
   * the (i)frame viewport so it doesn't get clipped inside small iframes.
   * Instead, this will allow the popup to scroll internally if needed.
   */
  requestAnimationFrame(() => {
    const viewportHeight = window.innerHeight;
    const viewportWidth = window.innerWidth;
    const margin = 8;
    const spaceBelow = viewportHeight - inputRect.bottom - margin;
    const spaceAbove = inputRect.top - margin;

    let availableHeight = spaceBelow;
    if (spaceBelow < 160 && spaceAbove > spaceBelow) {
      // Flip above the input
      const popupHeight = popup.offsetHeight;
      const constrainedHeight = Math.min(popupHeight, spaceAbove);
      const newTop = useFixedPositioning
        ? inputRect.top - constrainedHeight - 4
        : inputRect.top - rootContainerRect.top - constrainedHeight - 4;
      popup.style.top = `${newTop}px`;
      availableHeight = spaceAbove;
    }

    popup.style.maxHeight = `${Math.max(80, availableHeight)}px`;
    popup.style.overflowY = 'auto';

    // Clamp horizontally so the popup stays inside the viewport
    const popupWidth = popup.offsetWidth;
    if (inputRect.left + popupWidth > viewportWidth - margin) {
      const newLeft = Math.max(margin, viewportWidth - popupWidth - margin);
      popup.style.left = useFixedPositioning
        ? `${newLeft}px`
        : `${newLeft - rootContainerRect.left}px`;
    }
  });

  return popup;
}

/**
 * Create a loading popup.
 */
export function createLoadingPopup(input: HTMLInputElement, message: string, rootContainer: HTMLElement) : HTMLElement {
  /**
   * Get the loading wrapper HTML.
   */
  const getLoadingHtml = (message: string): string => `
    <div class="av-loading-container">
      <div class="av-loading-spinner"></div>
      <span class="av-loading-text">${message}</span>
    </div>
  `;

  const popup = createBasePopup(input, rootContainer);
  popup.innerHTML = getLoadingHtml(message);

  rootContainer.appendChild(popup);
  return popup;
}

/**
 * Update the item list content in the popup.
 *
 * @param items - The items to display.
 * @param itemList - The item list element.
 * @param input - The input element that triggered the popup. Required when filling items to know which form to fill.
 */
export async function updateLoginAutofillPopupContent(items: AutofillItemSummary[], itemList: HTMLElement | null, input: HTMLInputElement, rootContainer: HTMLElement, noMatchesText?: string, recentlySelected?: ItemRef | null) : Promise<void> {
  if (!itemList) {
    itemList = document.getElementById('aliasvault-credential-list') as HTMLElement;
  }

  if (!itemList) {
    return;
  }

  // Clear existing content
  itemList.innerHTML = '';

  // Add items using the shared function
  const itemElements = createItemList(items, input, rootContainer, noMatchesText, recentlySelected);
  itemElements.forEach(element => itemList.appendChild(element));
}

/**
 * Build a small history-arrow SVG badge indicating this item was the most recently
 * autofilled on this site, so the user can quickly spot it among multiple matches.
 */
function createRecentlySelectedIcon(): SVGSVGElement {
  const svg = createUiIconElement<SVGSVGElement>(document, 'clock', { stroke: '#6b7280' });
  svg.style.width = '12px';
  svg.style.height = '12px';
  svg.style.flexShrink = '0';

  return svg;
}

/**
 * Remove existing popup (if any exists).
 */
export function removeExistingPopup(container: HTMLElement) : void {
  const existingInContainer = container.querySelector('#aliasvault-credential-popup');

  if (existingInContainer) {
    // Remove event listeners before removing the element
    if (popupListeners && popupListeners.has(container)) {
      const listener = popupListeners.get(container);
      if (listener) {
        container.removeEventListener('mousedown', listener);
        popupListeners.delete(container);
      }
    }

    // Cleanup TOTP interval
    cleanupTotpInterval();

    existingInContainer.remove();
  }
}

/**
 * Create auto-fill popup
 */
export async function createLoginAutofillPopup(input: HTMLInputElement, items: AutofillItemSummary[] | undefined, rootContainer: HTMLElement, recentlySelected?: ItemRef | null) : Promise<void> {
  // Remember the input so a credential created in the full popup window can be filled back here.
  lastAutofillInput = input;

  // Get all translations first
  const newText = await t('content.new');
  const searchPlaceholder = await t('items.searchPlaceholder');
  const hideFor1HourText = await t('content.hideFor1Hour');
  const hidePermanentlyText = await t('content.hidePermanently');
  const noMatchesText = await t('content.noMatchesFound');

  if (isAnchorGone(input)) {
    removeExistingPopup(rootContainer);
    return;
  }

  const popup = createBasePopup(input, rootContainer);

  /*
   * Conditional passkey autofill: when a page has a pending conditional get() request and we
   * hold matching passkeys, the popup gains a persistent pill nav switching between a passkey
   * view and the credential view.
   */
  const passkeySection = await createPasskeySection(rootContainer);

  // Create credential list container with ID
  const credentialList = document.createElement('div');
  credentialList.id = 'aliasvault-credential-list';
  credentialList.className = 'av-credential-list';
  popup.appendChild(credentialList);

  // Add initial items (already filtered by background script, which only returns items with something to fill)
  if (!items) {
    items = [];
  }

  await updateLoginAutofillPopupContent(items, credentialList, input, rootContainer, noMatchesText, recentlySelected);

  // Add divider
  const divider = document.createElement('div');
  divider.className = 'av-divider';
  popup.appendChild(divider);

  // Add action buttons container
  const actionContainer = document.createElement('div');
  actionContainer.className = 'av-action-container';

  const createButton = createNewItemButton(input, rootContainer, newText, ItemTypes.Login);

  // Create search input with native placeholder.
  const searchInput = createSearchInput(searchPlaceholder);

  // Handle search input.
  let searchTimeout: NodeJS.Timeout | null = null;
  searchInput.addEventListener('input', async () => {
    await handleSearchInput(searchInput, items, rootContainer, searchTimeout, credentialList, input, noMatchesText, recentlySelected);
  });

  const closeButton = createCloseButton(popup, rootContainer, hideFor1HourText, hidePermanentlyText);

  actionContainer.appendChild(searchInput);
  actionContainer.appendChild(createButton);
  actionContainer.appendChild(closeButton);
  popup.appendChild(actionContainer);

  /*
   * When passkeys are offered, show the pill nav and the passkey section.
   */
  if (passkeySection) {
    const credentialsText = await t('items.title');
    const passkeysText = await t('common.passkeys');
    const credentialsLabel = items.length > 0 ? `${credentialsText} (${items.length})` : credentialsText;
    const passkeysLabel = `${passkeysText} (${passkeySection.count})`;

    // Build the segmented pill nav and pin it to the very top of the popup.
    const pillNav = document.createElement('div');
    pillNav.className = 'av-pill-nav';
    const passkeysPill = createViewSwitchPill(passkeysLabel);
    const credentialsPill = createViewSwitchPill(credentialsLabel);
    pillNav.appendChild(passkeysPill);
    pillNav.appendChild(credentialsPill);
    popup.insertBefore(pillNav, popup.firstChild);
    popup.insertBefore(passkeySection.list, credentialList);

    const whenPasskeysShown = [passkeySection.list];
    const whenCredentialsShown = [credentialList, divider, actionContainer];
    let showingPasskeys = true;

    /**
     * Apply the current view: highlight the active pill and show only that view's elements.
     */
    const applyView = (): void => {
      passkeysPill.classList.toggle('av-pill-active', showingPasskeys);
      credentialsPill.classList.toggle('av-pill-active', !showingPasskeys);
      whenPasskeysShown.forEach((element) => {
        element.style.display = showingPasskeys ? '' : 'none';
      });
      whenCredentialsShown.forEach((element) => {
        element.style.display = showingPasskeys ? 'none' : '';
      });
      if (!showingPasskeys) {
        // Focus the search field so the user can immediately filter the revealed list.
        searchInput.focus();
      }
    };

    /**
     * Add click handlers to the pill nav so clicking it selects its view (passkeys or credentials).
     */
    const wirePill = (pill: HTMLElement, selectsPasskeys: boolean): void => {
      pill.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      pill.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        showingPasskeys = selectsPasskeys;
        applyView();
      });
    };
    wirePill(passkeysPill, true);
    wirePill(credentialsPill, false);

    // Default to the passkey view: if the user has a passkey, that's the likely choice.
    applyView();
  }

  /**
   * Handle clicking outside the popup.
   */
  const handleClickOutside = (event: MouseEvent) : void => {
    const popup = rootContainer.querySelector('#aliasvault-credential-popup');
    // If popup doesn't exist, remove the listener
    if (!popup) {
      document.removeEventListener('mousedown', handleClickOutside);
      return;
    }

    // Check if the click is outside the popup and outside the input/icon UI.
    if (!isClickInsidePopupUi(event, popup, input)) {
      removeExistingPopup(rootContainer);
    }
  };

  // Add the event listener for clicking outside
  document.addEventListener('mousedown', handleClickOutside);
  rootContainer.appendChild(popup);
}

/**
 * Create vault locked popup.
 */
export async function createVaultLockedPopup(input: HTMLInputElement, rootContainer: HTMLElement, popupType: PopupType = DEFAULT_POPUP_TYPE): Promise<void> {
  /**
   * Handle unlock click: open the unlock window, and reopen this field's autofill popup once the vault is unlocked.
   */
  const handleUnlockClick = () : void => {
    pendingUnlockResume = { input, popupType, expiresAt: Date.now() + UNLOCK_RESUME_WINDOW_MS };
    sendMessage('POPUP_OPEN');
    removeExistingPopup(rootContainer);
  }

  if (isAnchorGone(input)) {
    removeExistingPopup(rootContainer);
    return;
  }

  const popup = createBasePopup(input, rootContainer);
  popup.classList.add('av-vault-locked');

  // Create container for message and button
  const container = document.createElement('div');
  container.className = 'av-vault-locked-container';

  // Make the entire container clickable with security validation
  addReliableClickHandler(container, handleUnlockClick);
  container.style.cursor = 'pointer';

  // Add message
  const messageElement = document.createElement('div');
  messageElement.className = 'av-vault-locked-message';
  messageElement.textContent = await t('content.vaultLocked');
  container.appendChild(messageElement);

  // Add unlock button with SVG icon
  const button = document.createElement('button');
  button.title = 'Unlock AliasVault';
  button.className = 'av-vault-locked-button';
  button.innerHTML = `
    ${uiIconSvg('lock-closed', { class: 'av-icon-lock' })}
  `;
  container.appendChild(button);

  // Add the container to the popup
  popup.appendChild(container);

  // Add close button as a separate element positioned to the right
  const closeButton = document.createElement('button');
  closeButton.className = 'av-button av-button-close av-vault-locked-close';
  closeButton.title = 'Dismiss popup';
  closeButton.innerHTML = `
    ${uiIconSvg('x', { class: 'av-icon' })}
  `;

  // Position the close button to the right of the container
  closeButton.style.position = 'absolute';
  closeButton.style.right = '8px';
  closeButton.style.top = '50%';
  closeButton.style.transform = 'translateY(-50%)';

  // Handle close button click with security validation
  addReliableClickHandler(closeButton, async (e) => {
    e.stopPropagation(); // Prevent opening the unlock popup
    await dismissVaultLockedPopup();
    removeExistingPopup(rootContainer);
  });

  popup.appendChild(closeButton);

  /**
   * Add event listener to document to close popup when clicking outside.
   */
  const handleClickOutside = (event: MouseEvent): void => {
    // Check if the click is outside the popup and outside the input/icon UI.
    if (!isClickInsidePopupUi(event, popup, input)) {
      removeExistingPopup(rootContainer);
      document.removeEventListener('mousedown', handleClickOutside);
    }
  };

  setTimeout(() => {
    document.addEventListener('mousedown', handleClickOutside);
  }, 100);

  rootContainer.appendChild(popup);
}

/**
 * Handle popup search input - searches entire vault when user types.
 * When empty, shows the initially URL-filtered items.
 * When user types, searches ALL items in vault (not just the pre-filtered set).
 *
 * @param searchInput - The search input element
 * @param initialItems - The initially URL-filtered items to show when search is empty
 * @param rootContainer - The root container element
 * @param searchTimeout - Timeout for debouncing search
 * @param itemList - The item list element to update
 * @param input - The input field that triggered the popup
 * @param noMatchesText - Text to show when no matches found
 */
async function handleSearchInput(searchInput: HTMLInputElement, initialItems: AutofillItemSummary[], rootContainer: HTMLElement, searchTimeout: NodeJS.Timeout | null, itemList: HTMLElement | null, input: HTMLInputElement, noMatchesText?: string, recentlySelected?: ItemRef | null) : Promise<void> {
  if (searchTimeout) {
    clearTimeout(searchTimeout);
  }

  const searchTerm = searchInput.value.trim();

  if (searchTerm === '') {
    // If search is empty, show the initially URL-filtered items with the recently-used star restored
    await updateLoginAutofillPopupContent(initialItems, itemList, input, rootContainer, noMatchesText, recentlySelected);
  } else {
    // Search in full vault with search term
    const response = await sendMessage('AUTOFILL_LOGIN_SEARCH_ITEMS', {
      searchTerm: searchTerm
    });

    if (response.success && response.items) {
      // Search results don't carry prioritization, so don't highlight any item
      await updateLoginAutofillPopupContent(response.items, itemList, input, rootContainer, noMatchesText);
    } else {
      // On error, fallback to showing initial filtered items
      await updateLoginAutofillPopupContent(initialItems, itemList, input, rootContainer, noMatchesText, recentlySelected);
    }
  }
}

/**
 * Build small passkey badge icon shown next to a service name to mark that the entry is (or has) a passkey.
 */
function createPasskeyBadgeIcon(): SVGSVGElement {
  const svg = createUiIconElement<SVGSVGElement>(document, 'key', { 'class': 'av-passkey-icon', 'aria-label': 'Has passkey' });
  svg.style.width = '14px';
  svg.style.height = '14px';
  svg.style.flexShrink = '0';
  svg.style.opacity = '0.7';

  return svg;
}

/**
 * Build logo box for a credential/passkey/TOTP row: the item's logo when it has one, otherwise its type icon.
 */
function createLogoContainer(logoSrc: string | null, typeIcon: ItemTypeIconKey): HTMLElement {
  const logoContainer = document.createElement('div');
  logoContainer.className = 'av-credential-logo';

  if (logoSrc) {
    const img = document.createElement('img');
    img.src = logoSrc;
    img.alt = '';
    logoContainer.appendChild(img);
  } else {
    logoContainer.innerHTML = ItemTypeIconSvgs[typeIcon];
  }

  return logoContainer;
}

/**
 * Build popout icon shown at the trailing edge of a row, which opens the underlying item in the full extension popup.
 */
function createPopoutIcon(item: ItemRef, rootContainer: HTMLElement): HTMLElement {
  const popoutIcon = document.createElement('div');
  popoutIcon.className = 'av-popout-icon';
  popoutIcon.innerHTML = `
      ${uiIconSvg('external-link', { class: 'av-icon' })}
    `;

  addReliableClickHandler(popoutIcon, (e) => {
    e.stopPropagation(); // Don't trigger the row's primary action.
    sendMessage('POPUP_OPEN_WITH_ITEM', { itemId: item.Id, manifestId: item.ManifestId });
    removeExistingPopup(rootContainer);
  });

  return popoutIcon;
}

/**
 * Build passkey side of the autofill popup: a short hint line that makes the passkey view 
 * recognisably different from the credential view, the scrollable list of passkey sign-in rows, 
 * and the passkey count (for the pill-nav label).
 */
async function createPasskeySection(rootContainer: HTMLElement): Promise<{ list: HTMLElement; count: number } | null> {
  if (!hasPendingConditionalRequest()) {
    return null;
  }

  const options = getConditionalPasskeyOptions();
  if (options.length === 0) {
    return null;
  }

  /*
   * Reuse the credential-list scroll styling but cap the height so at most ~3 passkeys are
   * visible before the list scrolls, leaving room for the view-switch toggle below.
   */
  const list = document.createElement('div');
  list.className = 'av-credential-list av-passkey-list';

  /*
   * Hint caption as the first row inside the scroll area, so it scrolls away with the list.
   */
  const hint = document.createElement('div');
  hint.className = 'av-passkey-hint';
  hint.textContent = await t('content.loginWithPasskey');
  list.appendChild(hint);

  options.forEach((option) => {
    const itemElement = document.createElement('div');
    itemElement.className = 'av-credential-item';

    const itemInfo = document.createElement('div');
    itemInfo.className = 'av-credential-info';

    itemInfo.appendChild(createLogoContainer(option.logoSrc, option.typeIcon));

    const textContainer = document.createElement('div');
    textContainer.className = 'av-credential-text';

    // Service name with a passkey badge so the row is recognisable as a passkey sign-in.
    const serviceName = document.createElement('div');
    serviceName.className = 'av-service-name';
    const serviceNameContainer = document.createElement('div');
    serviceNameContainer.style.display = 'flex';
    serviceNameContainer.style.alignItems = 'center';
    serviceNameContainer.style.gap = '4px';
    const serviceNameText = document.createElement('span');
    serviceNameText.textContent = option.serviceName;
    serviceNameContainer.appendChild(serviceNameText);
    serviceNameContainer.appendChild(createPasskeyBadgeIcon());
    serviceName.appendChild(serviceNameContainer);
    textContainer.appendChild(serviceName);

    if (option.username) {
      const details = document.createElement('div');
      details.className = 'av-service-details';
      details.textContent = option.username;
      textContainer.appendChild(details);
    }

    itemInfo.appendChild(textContainer);
    itemElement.appendChild(itemInfo);

    // Popout icon opens the underlying credential in the full extension popup.
    itemElement.appendChild(createPopoutIcon({ Id: option.itemId, ManifestId: option.manifestId }, rootContainer));

    addReliableClickHandler(itemInfo, () => {
      // Explicit user action - keep the vault from auto-locking mid-assertion.
      sendMessage('AUTO_LOCK_RESET_TIMER').catch(() => {
        // Ignore: background may be asleep.
      });
      void completeConditionalWithPasskey(option.id, option.manifestId);
      removeExistingPopup(rootContainer);
    });

    list.appendChild(itemElement);
  });

  return { list, count: options.length };
}

/**
 * Build a single segment button for the passkey/credentials pill nav shown at the top of the
 * autofill popup when conditional passkeys are offered (e.g. "Passkeys (2)" or
 * "Credentials (3)"). The caller marks the active segment via the `av-pill-active` class.
 *
 * @param label - The segment text, including the match count.
 */
function createViewSwitchPill(label: string): HTMLButtonElement {
  const pill = document.createElement('button');
  pill.type = 'button';
  pill.className = 'av-pill';
  pill.textContent = label;
  return pill;
}

/**
 * Create item list content for popup
 *
 * @param items - The items to display.
 * @param input - The input element that triggered the popup. Required when filling items to know which form to fill.
 * @param fill - Fills the picked item into the form of `input`; a login fill unless the popup lists another item type.
 */
function createItemList(items: AutofillItemSummary[], input: HTMLInputElement, rootContainer: HTMLElement, noMatchesText?: string, recentlySelected?: ItemRef | null, fill: (item: ItemRef, input: HTMLInputElement, confirm: boolean) => Promise<void> = fillItem): HTMLElement[] {
  const elements: HTMLElement[] = [];

  if (items.length > 0) {
    items.forEach((item) => {
      const itemElement = document.createElement('div');
      itemElement.className = 'av-credential-item';

      // Create container for item info (logo + username)
      const itemInfo = document.createElement('div');
      itemInfo.className = 'av-credential-info';

      itemInfo.appendChild(createLogoContainer(item.LogoSrc, item.TypeIcon));
      const itemTextContainer = document.createElement('div');
      itemTextContainer.className = 'av-credential-text';

      // Service name (primary text) with passkey indicator
      const serviceName = document.createElement('div');
      serviceName.className = 'av-service-name';

      // Create a flex container for service name and passkey icon
      const serviceNameContainer = document.createElement('div');
      serviceNameContainer.style.display = 'flex';
      serviceNameContainer.style.alignItems = 'center';
      serviceNameContainer.style.gap = '4px';

      const serviceNameText = document.createElement('span');
      serviceNameText.textContent = item.Name || '';
      serviceNameContainer.appendChild(serviceNameText);

      // Add "recently used" indicator if this item was the last autofill on this site
      if (recentlySelected != null && isSameItem(item, recentlySelected)) {
        serviceNameContainer.appendChild(createRecentlySelectedIcon());
      }
      
      serviceName.appendChild(serviceNameContainer);

      // Details container (secondary text): alias full name and username or email
      const detailsContainer = document.createElement('div');
      detailsContainer.className = 'av-service-details';
      detailsContainer.textContent = item.Details;

      itemTextContainer.appendChild(serviceName);
      itemTextContainer.appendChild(detailsContainer);
      itemInfo.appendChild(itemTextContainer);

      itemElement.appendChild(itemInfo);
      itemElement.appendChild(createPopoutIcon(item, rootContainer));

      /**
       * Fill the picked item; `confirm` has the background ask in an extension window first.
       */
      const pickItem = (confirm: boolean): void => {
        void fill(item, input, confirm);
        removeExistingPopup(rootContainer);
      };
      addReliableClickHandler(itemInfo, () => pickItem(false), () => pickItem(true));

      elements.push(itemElement);
    });
  } else {
    const noMatches = document.createElement('div');
    noMatches.className = 'av-no-matches';
    noMatches.textContent = noMatchesText || 'No matches found';
    elements.push(noMatches);
  }

  return elements;
}

/**
 * Create the search input of an autofill popup.
 */
function createSearchInput(placeholder: string): HTMLInputElement {
  const searchInput = document.createElement('input');
  searchInput.type = 'text';
  searchInput.placeholder = placeholder;
  searchInput.dataset.avDisable = 'true';
  searchInput.id = 'aliasvault-search-input';
  searchInput.className = 'av-search-input';
  return searchInput;
}

/**
 * Create the "New" button of an autofill popup, which opens the create-item window. The item created there is filled back
 * into the form of `input` on save.
 * @param itemType - The type the window starts with, or a function that picks it at the time of the click.
 */
function createNewItemButton(input: HTMLInputElement, rootContainer: HTMLElement, newText: string, itemType: ItemType | (() => ItemType)): HTMLButtonElement {
  const createButton = document.createElement('button');
  createButton.className = 'av-button av-button-primary';
  createButton.innerHTML = `
    ${uiIconSvg('plus', { class: 'av-icon' })}
    ${newText}
  `;

  /**
   * Handle create button click: open the full create-item popup. The user can switch to another type there using
   * the normal UI, and the created item is autofilled back into this page on save.
   */
  const handleCreateClick = (e: Event) : void => {
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();

    // Ensure the field has a stable id so the created item can be filled back into it.
    if (!input.id) {
      input.id = `aliasvault-input-${Math.random().toString(36).substring(2, 11)}`;
    }

    /*
     * Position the create-item window near the click so it opens in the user's line of focus
     * instead of the screen corner. Mouse screen coordinates are clamped so the whole window stays
     * on-screen; falls back to the browser default when no pointer position is available (keyboard).
     */
    const position = getCreatePopupPosition(e);

    const type = typeof itemType === 'function' ? itemType() : itemType;
    // Only a type that is named after the website (login, alias) gets the service name and page URL.
    const serviceInfo = getItemTypeInfo(type)?.autoDetectName ? ServiceDetectionUtility.getServiceInfo(document, window.location) : null;
    sendMessage('POPUP_OPEN_CREATE_CREDENTIAL', {
      itemTitle: serviceInfo?.suggestedNames[0] || '',
      currentUrl: serviceInfo?.currentUrl,
      itemType: type,
      elementIdentifier: input.id,
      left: position?.left,
      top: position?.top
    });

    removeExistingPopup(rootContainer);
  };

  // Add click listener with capture and prevent removal and security validation.
  addReliableClickHandler(createButton, handleCreateClick);

  return createButton;
}

/**
 * Create the close button of an autofill popup, which offers to hide the popup on this site for an hour or permanently.
 */
function createCloseButton(popup: HTMLElement, rootContainer: HTMLElement, hideFor1HourText: string, hidePermanentlyText: string): HTMLButtonElement {
  const closeButton = document.createElement('button');
  closeButton.className = 'av-button av-button-close';
  closeButton.innerHTML = `
    ${uiIconSvg('x', { class: 'av-icon' })}
  `;

  /**
   * Handle close button click - show context menu for hide options
   */
  const handleCloseClick = (e: Event): void => {
    e.stopPropagation();
    const rect = closeButton.getBoundingClientRect();
    const contextMenu = document.createElement('div');
    contextMenu.className = 'av-context-menu';
    contextMenu.style.position = 'fixed';
    contextMenu.style.left = `${rect.left}px`;
    contextMenu.style.top = `${rect.bottom + 4}px`;
    contextMenu.innerHTML = `
      <button class="av-context-menu-item" data-action="temporary">
        ${uiIconSvg('clock', { class: 'av-icon' })}
        ${hideFor1HourText}
      </button>
      <button class="av-context-menu-item" data-action="permanent">
        ${uiIconSvg('x', { class: 'av-icon' })}
        ${hidePermanentlyText}
      </button>
    `;

    // Remove any existing context menu
    const existingMenu = document.querySelector('.av-context-menu');
    if (existingMenu) {
      existingMenu.remove();
    }

    // Add the new context menu
    popup.appendChild(contextMenu);

    /**
     * Handle clicks on context menu items
     */
    const handleContextMenuClick = (e: Event): void => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      const target = e.target as HTMLElement;
      const menuItem = target.closest('.av-context-menu-item') as HTMLElement;
      if (!menuItem) {
        // Clicked outside the menu, close everything
        contextMenu.remove();
        removeExistingPopup(rootContainer);
        document.removeEventListener('click', handleContextMenuClick);
        return;
      }

      const action = menuItem.dataset.action;
      if (action === 'temporary') {
        disableAutoShowPopup(true);
      } else if (action === 'permanent') {
        disableAutoShowPopup(false);
      }
      contextMenu.remove();
      removeExistingPopup(rootContainer);
      document.removeEventListener('click', handleContextMenuClick);
    };

    // Add click listener to handle menu item clicks
    addReliableClickHandler(contextMenu, handleContextMenuClick);
  };

  // Add click handlers with security validation
  addReliableClickHandler(closeButton, (e: Event) => {
    handleCloseClick(e);
  });

  return closeButton;
}

/**
 * Disable auto-popup for current site
 */
export async function disableAutoShowPopup(temporary: boolean = false): Promise<void> {
  await sendMessage('CONTENT_DISABLE_AUTOFILL_FOR_SITE', { temporary });
}

/**
 * Dismiss vault locked popup for 4 hours if user is logged in, or for 7 days if user is not logged in.
 */
export async function dismissVaultLockedPopup(): Promise<void> {
  await sendMessage('CONTENT_DISMISS_VAULT_LOCKED_POPUP');
}

/**
 * Add click handler with validation and mousedown/mouseup backup for better click reliability in shadow DOM.
 *
 * Some websites due to their design cause the AliasVault autofill to re-trigger when clicking
 * outside of the input field, which causes the AliasVault popup to close before the click event
 * is registered. This is a workaround to ensure the click event is always registered.
 */
function addReliableClickHandler(
  element: HTMLElement,
  handler: (e: Event) => void,
  onObscured?: (e: Event) => void
): void {
  if (onObscured) {
    clickValidator.trackVisibility(element);
  }

  /**
   * Secure wrapper that validates clicks before executing handler
   */
  const secureHandler = async (e: Event): Promise<void> => {
    const mouseEvent = e as MouseEvent;

    if (!onObscured) {
      if (await clickValidator.validateClick(mouseEvent)) {
        handler(e);
      } else {
        console.warn(`[AliasVault Security] Blocked click action due to security validation failure`);
      }
      return;
    }

    const verdict = clickValidator.verifyClick(mouseEvent, element);
    if (verdict === 'allowed') {
      handler(e);
    } else if (verdict === 'obscured') {
      onObscured(e);
    } else {
      console.warn(`[AliasVault Security] Blocked click action due to security validation failure`);
    }
  };

  // Add primary click listener with capture and prevent removal
  element.addEventListener('click', secureHandler, {
    capture: true,
    passive: false
  });

  // Backup click handling using mousedown/mouseup if needed
  let isMouseDown = false;
  element.addEventListener('mousedown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    isMouseDown = true;
  }, { capture: true });

  element.addEventListener('mouseup', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (isMouseDown) {
      await secureHandler(e);
    }
    isMouseDown = false;
  }, { capture: true });
}

/**
 * Create upgrade required popup.
 */
export async function createUpgradeRequiredPopup(input: HTMLInputElement, rootContainer: HTMLElement, errorMessage: string): Promise<void> {
  /**
   * Handle upgrade click.
   */
  const handleUpgradeClick = () : void => {
    sendMessage('POPUP_OPEN');
    removeExistingPopup(rootContainer);
  }

  if (isAnchorGone(input)) {
    removeExistingPopup(rootContainer);
    return;
  }

  const popup = createBasePopup(input, rootContainer);
  popup.classList.add('av-upgrade-required');

  // Create container for message and button
  const container = document.createElement('div');
  container.className = 'av-upgrade-required-container';

  addReliableClickHandler(container, handleUpgradeClick);
  container.style.cursor = 'pointer';

  // Add message
  const messageElement = document.createElement('div');
  messageElement.className = 'av-upgrade-required-message';
  messageElement.textContent = errorMessage;
  container.appendChild(messageElement);

  // Add upgrade button with SVG icon
  const button = document.createElement('button');
  button.title = await t('content.openAliasVaultToUpgrade');
  button.className = 'av-upgrade-required-button';
  button.innerHTML = `
    ${uiIconSvg('collection', { class: 'av-icon-upgrade' })}
  `;
  container.appendChild(button);

  // Add the container to the popup
  popup.appendChild(container);

  // Add close button as a separate element positioned to the right
  const closeButton = document.createElement('button');
  closeButton.className = 'av-button av-button-close av-upgrade-required-close';
  closeButton.title = await t('content.dismissPopup');
  closeButton.innerHTML = `
    ${uiIconSvg('x', { class: 'av-icon' })}
  `;

  // Position the close button to the right of the container
  closeButton.style.position = 'absolute';
  closeButton.style.right = '8px';
  closeButton.style.top = '50%';
  closeButton.style.transform = 'translateY(-50%)';

  // Handle close button click
  addReliableClickHandler(closeButton, (e) => {
    e.stopPropagation(); // Prevent opening the upgrade popup
    removeExistingPopup(rootContainer);
  });

  popup.appendChild(closeButton);

  /**
   * Add event listener to document to close popup when clicking outside.
   */
  const handleClickOutside = (event: MouseEvent): void => {
    // Check if the click is outside the popup and outside the input/icon UI.
    if (!isClickInsidePopupUi(event, popup, input)) {
      removeExistingPopup(rootContainer);
      document.removeEventListener('mousedown', handleClickOutside);
    }
  };

  setTimeout(() => {
    document.addEventListener('mousedown', handleClickOutside);
  }, 100);

  rootContainer.appendChild(popup);
}
