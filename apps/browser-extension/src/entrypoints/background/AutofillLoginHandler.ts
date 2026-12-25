import { AppErrorCode, formatErrorWithCode } from '@aliasvault/client/api/errors/AppErrorCodes';
import { isSameItem, scopedKey, type ItemRef } from '@aliasvault/client/database/ItemRef';
import { applySearchFilter } from '@aliasvault/client/items/ItemFilters';
import { getItemTypeIcon } from '@aliasvault/client/items/ItemTypeRegistry';
import { generateTotpCode } from '@aliasvault/client/items/TotpUtility';
import { getOrCreateDeviceId } from '@aliasvault/client/platform/DeviceId';
import { filterItems, AutofillMatchingMode, extractRootDomain, isUrlAlreadyLinked } from '@aliasvault/client/rust/RustCore';
import { FieldKey, getFieldValue, getFieldValues, itemToCredential, itemTypeSupportsLoginAutofill, ItemTypes, normalizeTotpPeriod, type Credential, type Item } from '@aliasvault/models/vault';

import { askAutofillSafetyCheck } from '@/entrypoints/background/AutofillSafetyCheckHandler';
import { addPageUrlToItem, createVaultSqliteClient, handleGetEncryptionKey, handleRecordItemUsage, hasLoginCredentials, itemLogoSrc } from '@/entrypoints/background/VaultMessageHandler';

import { logFailure } from '@/utils/Diagnostics';
import { LocalPreferencesService } from '@/utils/LocalPreferencesService';
import type { TotpCodePreview } from '@/utils/messaging/ExtensionMessaging';
import { RecentlySelectedItemService } from '@/utils/RecentlySelectedItemService';
import type { AutofillItemSummary, ItemsResponse } from '@/utils/types/messaging/ItemsResponse';

import { t } from '@/i18n/StandaloneI18n';

/**
 * Where an autofill message came from, as reported by the browser.
 */
export type AutofillSender = {
  tabId?: number;
  pageUrl: string | null;
};

/**
 * Reduce an item to what the in-page popup shows before the user picks it.
 */
function toAutofillSummary(item: Item): AutofillItemSummary {
  const firstName = getFieldValue(item, FieldKey.AliasFirstName);
  const lastName = getFieldValue(item, FieldKey.AliasLastName);
  const login = getFieldValue(item, FieldKey.LoginUsername) || getFieldValue(item, FieldKey.LoginEmail);

  const details: string[] = [];
  if (firstName && lastName) {
    details.push(`${firstName} ${lastName}`);
  }
  if (login) {
    details.push(login);
  }

  return { Id: item.Id, ManifestId: item.ManifestId, Name: item.Name ?? '', LogoSrc: itemLogoSrc(item), TypeIcon: getItemTypeIcon(item), Details: details.join(' · ') };
}

/**
 * Whether an item has a login autofill type and carries a username, email or password, so it can fill a login form.
 */
function canFillLoginForm(item: Item): boolean {
  return itemTypeSupportsLoginAutofill(item.ItemType) && hasLoginCredentials(item);
}

/**
 * Remember an item the user picked on the sender's page (recently selected for its root domain) and record the use.
 */
async function recordAutofill(item: ItemRef, sender: AutofillSender): Promise<void> {
  if (sender.pageUrl) {
    await RecentlySelectedItemService.setRecentlySelected({ Id: item.Id, ManifestId: item.ManifestId }, await extractRootDomainFromUrl(sender.pageUrl));
  }
  void handleRecordItemUsage({ itemId: item.Id, manifestId: item.ManifestId, action: 'autofill' });
}

/**
 * Whether the item fills without asking: its URL matches the page and no better match in `listedItems` hides it from the suggestions,
 * or it was already filled on this root domain within the last minute (multi-step logins).
 */
async function matchesSenderPage(item: Item, pageUrl: string, listedItems: Item[]): Promise<boolean> {
  // An item without a URL only matches by name, which a look-alike domain can trigger; it needs the window, which can also link a URL.
  const itemUrls = getFieldValues(item, FieldKey.LoginUrl).filter((url) => url.trim() !== '');
  const matchingMode = await LocalPreferencesService.getAutofillMatchingMode();
  if (itemUrls.length > 0) {
    // Adding the page URL does not help a hidden item or one that already has this host, so those only need to match by themselves.
    const canBeOutranked = isSuggested(item) && !await isUrlAlreadyLinked(itemUrls, pageUrl);
    const otherItems = canBeOutranked ? listedItems.filter((other) => isSuggested(other) && !isSameItem(other, item)) : [];

    // The item goes first, so only a better match can leave it out and never the cap on the number of results.
    if ((await filterItems([item, ...otherItems], pageUrl, '', matchingMode)).some((match) => isSameItem(match, item))) {
      return true;
    }
  }

  const recentlySelected = await RecentlySelectedItemService.getRecentlySelected(await extractRootDomainFromUrl(pageUrl));
  return recentlySelected !== null && isSameItem(item, recentlySelected);
}

/**
 * How the item may be filled into the page, or null when the user said no. A matching pick goes through as-is ('matched'); an
 * item the page does not suggest, or a pick the in-page popup could not verify (`confirm`), first needs the user's yes in the safety
 * check window ('confirmed'), which can also add the page URL to the item.
 */
async function getFillApproval(item: Item, pageUrl: string, tabId: number | undefined, confirm: boolean, listedItems: Item[]): Promise<'matched' | 'confirmed' | null> {
  const matchesPage = await matchesSenderPage(item, pageUrl, listedItems);
  if (matchesPage && !confirm) {
    return 'matched';
  }

  const answer = await askAutofillSafetyCheck({
    itemType: item.ItemType,
    itemName: item.Name ?? '',
    itemDetails: toAutofillSummary(item).Details,
    itemUrls: getFieldValues(item, FieldKey.LoginUrl),
    logoSrc: itemLogoSrc(item) ?? undefined,
    pageHost: new URL(pageUrl).hostname,
    matchesPage,
  }, tabId);

  // The vault may have been locked while the window was open.
  if (answer === 'cancel' || await handleGetEncryptionKey() === null) {
    return null;
  }

  if (answer === 'link' && !matchesPage) {
    await addPageUrlToItem(item, pageUrl);
  }
  return 'confirmed';
}

/**
 * Whether the item may be suggested for the page. A hidden item only leaves the page's matches: search and a recent pick still reach it.
 */
function isSuggested(item: Item): boolean {
  return !item.IsHiddenFromAutofill;
}

/**
 * Filter items by URL matching.
 *
 * @param items - The items to filter
 * @param currentUrl - The current URL of the page
 * @param pageTitle - The title of the page
 * @param matchingModeStr - The matching mode to use (default: DEFAULT)
 * @returns The filtered items
 */
function filterItemsByUrl(items: Item[], currentUrl: string, pageTitle: string, matchingModeStr?: string): Promise<Item[]> {
  const matchingMode = matchingModeStr ? (matchingModeStr as typeof AutofillMatchingMode[keyof typeof AutofillMatchingMode]) : AutofillMatchingMode.DEFAULT;
  return filterItems(items, currentUrl, pageTitle, matchingMode);
}

/**
 * Prioritize recently selected item in the filtered items list.
 * If a recently selected item exists and is valid, ensure it's at the front of the array.
 * If the item is not in the filtered results, fetch it from the vault and add it.
 *
 * @param items - The filtered items array
 * @param rootDomain - The current root domain for recently selected item validation
 * @param allItems - All items from the vault (to fetch recently selected if not in filtered)
 * @returns The items (with recently selected prioritized) and the matched item, if any
 */
async function prioritizeRecentlySelectedItem(
  items: Item[],
  rootDomain: string,
  allItems: Item[]
): Promise<{ items: Item[], recentlySelected: ItemRef | null }> {
  const recentlySelected = await RecentlySelectedItemService.getRecentlySelected(rootDomain);

  if (!recentlySelected) {
    return { items, recentlySelected: null };
  }

  // Find the recently selected item in the filtered results
  const recentlySelectedIndex = items.findIndex(item => isSameItem(item, recentlySelected));

  if (recentlySelectedIndex !== -1) {
    // Item is already in filtered results - move it to the front
    const recentlySelectedItem = items[recentlySelectedIndex];
    const reorderedItems = [
      recentlySelectedItem,
      ...items.slice(0, recentlySelectedIndex),
      ...items.slice(recentlySelectedIndex + 1)
    ];
    return { items: reorderedItems, recentlySelected };
  }

  // Item is not in filtered results - fetch it from all items and prepend it
  const recentlySelectedItem = allItems.find(item => isSameItem(item, recentlySelected));

  if (!recentlySelectedItem) {
    // Item not found in vault (might have been deleted)
    return { items, recentlySelected: null };
  }

  // Prepend the recently selected item to the filtered results
  return { items: [recentlySelectedItem, ...items], recentlySelected };
}

/**
 * The root domain of a URL, or the URL itself when it does not parse.
 */
async function extractRootDomainFromUrl(url: string): Promise<string> {
  try {
    const urlObj = new URL(url);
    return await extractRootDomain(urlObj.hostname);
  } catch {
    return url;
  }
}

/**
 * Filter items by search term for the in-page autofill popup, with the same matching as the popup and web app search
 * (core/client applySearchFilter).
 *
 * @param items - The items to filter
 * @param searchTerm - The search term to use
 * @returns The filtered items
 */
function filterItemsBySearchTerm(items: Item[], searchTerm: string): Item[] {
  if (!searchTerm || searchTerm.trim() === '') {
    return [];
  }
  return applySearchFilter([...items].sort((a: Item, b: Item) => (a.Name ?? '').localeCompare(b.Name ?? '')), searchTerm);
}

/**
 * Get the fillable items matching the sender's page (for autofill), as summaries.
 *
 * @param message - Filtering parameters: pageTitle, matchingMode, includeRecentlySelected, and onlyAliases to list only the aliases,
 * the items that fill a name field
 * @param sender - The sending frame; its URL is what items are matched against.
 */
export async function handleGetFilteredItems(
  message: { pageTitle: string, matchingMode?: string, includeRecentlySelected?: boolean, onlyAliases?: boolean },
  sender: AutofillSender
) : Promise<ItemsResponse> {
  const encryptionKey = await handleGetEncryptionKey();

  if (!encryptionKey) {
    // E-202: Vault is locked
    return { success: false, error: formatErrorWithCode(await t('common.errors.vaultIsLocked'), AppErrorCode.VAULT_LOCKED) };
  }

  try {
    if (!sender.pageUrl) {
      return { success: true, items: [] };
    }

    const sqliteClient = await createVaultSqliteClient();
    const allItems = sqliteClient.items.getAllForAutofill(await getOrCreateDeviceId()).filter(canFillLoginForm).filter((item) => !message.onlyAliases || item.ItemType === ItemTypes.Alias);
    const filteredItems = await filterItemsByUrl(allItems.filter(isSuggested), sender.pageUrl, message.pageTitle, message.matchingMode);

    // Prioritize recently selected item for multi-step login flows (opt-in only)
    if (message.includeRecentlySelected) {
      const rootDomain = await extractRootDomainFromUrl(sender.pageUrl);
      const prioritized = await prioritizeRecentlySelectedItem(filteredItems, rootDomain, allItems);
      return { success: true, items: prioritized.items.map(toAutofillSummary), recentlySelected: prioritized.recentlySelected };
    }

    return { success: true, items: filteredItems.map(toAutofillSummary) };
  } catch (error) {
    logFailure('Error getting filtered items', error);
    // E-304: Item read failed
    return { success: false, error: formatErrorWithCode(await t('common.errors.unknownError'), AppErrorCode.ITEM_READ_FAILED) };
  }
}

/**
 * Search the fillable items of the entire vault (name, fields), as summaries.
 *
 * @param message - Search parameters: searchTerm, and onlyAliases to search only the aliases
 */
export async function handleGetSearchItems(
  message: { searchTerm: string, onlyAliases?: boolean }
) : Promise<ItemsResponse> {
  const encryptionKey = await handleGetEncryptionKey();

  if (!encryptionKey) {
    // E-202: Vault is locked
    return { success: false, error: formatErrorWithCode(await t('common.errors.vaultIsLocked'), AppErrorCode.VAULT_LOCKED) };
  }

  try {
    const sqliteClient = await createVaultSqliteClient();
    const allItems = sqliteClient.items.getAll().filter(canFillLoginForm).filter((item) => !message.onlyAliases || item.ItemType === ItemTypes.Alias);
    const searchResults = filterItemsBySearchTerm(allItems, message.searchTerm);

    return { success: true, items: searchResults.map(toAutofillSummary) };
  } catch (error) {
    logFailure('Error searching items', error);
    // E-304: Item read failed during search
    return { success: false, error: formatErrorWithCode(await t('common.errors.unknownError'), AppErrorCode.ITEM_READ_FAILED) };
  }
}

/**
 * Hand out the fill data of the one item the user picked in the in-page popup, and remember the pick for the sender's tab.
 * An item of another website, or a pick the popup could not verify, is only handed out after the user confirms it.
 *
 * @param message - The item to fill, and whether the popup asks for a confirmation.
 * @param sender - The sending frame.
 */
export async function handleGetAutofillCredential(
  message: { itemId: string; manifestId: string; confirm?: boolean },
  sender: AutofillSender
): Promise<{ success: boolean; credential?: Credential; confirmedByUser?: boolean; error?: string; cancelled?: boolean }> {
  const encryptionKey = await handleGetEncryptionKey();

  if (!encryptionKey) {
    return { success: false, error: formatErrorWithCode(await t('common.errors.vaultIsLocked'), AppErrorCode.VAULT_LOCKED) };
  }

  try {
    const sqliteClient = await createVaultSqliteClient();
    const item = sqliteClient.items.getById({ Id: message.itemId, ManifestId: message.manifestId });
    if (!item || !sender.pageUrl) {
      return { success: false, error: formatErrorWithCode(await t('common.errors.unknownError'), AppErrorCode.ITEM_READ_FAILED) };
    }

    const listedItems = sqliteClient.items.getAll().filter(canFillLoginForm);
    const approval = await getFillApproval(item, sender.pageUrl, sender.tabId, message.confirm === true, listedItems);
    if (approval === null) {
      return { success: false, cancelled: true };
    }

    const { Id, ServiceName, Username, Password, Alias } = itemToCredential(item);

    await recordAutofill(item, sender);

    return { success: true, credential: { Id, ServiceName, Username, Password, Alias }, confirmedByUser: approval === 'confirmed' };
  } catch (error) {
    logFailure('Error getting autofill credential', error);
    return { success: false, error: formatErrorWithCode(await t('common.errors.unknownError'), AppErrorCode.ITEM_READ_FAILED) };
  }
}

/**
 * Get items that have TOTP codes and match the sender's page, as summaries.
 * Used for TOTP autofill popup to show only items with 2FA codes.
 *
 * @param message - Filtering parameters: pageTitle, matchingMode
 * @param sender - The sending frame; its URL is what items are matched against.
 */
export async function handleGetItemsWithTotp(
  message: { pageTitle: string, matchingMode?: string },
  sender: AutofillSender
): Promise<ItemsResponse> {
  const encryptionKey = await handleGetEncryptionKey();

  if (!encryptionKey) {
    return { success: false, error: formatErrorWithCode(await t('common.errors.vaultIsLocked'), AppErrorCode.VAULT_LOCKED) };
  }

  try {
    if (!sender.pageUrl) {
      return { success: true, items: [] };
    }

    const sqliteClient = await createVaultSqliteClient();
    const allItems = sqliteClient.items.getAllForAutofill(await getOrCreateDeviceId());

    // Filter to only items with TOTP codes
    const itemsWithTotp = allItems.filter((item: Item) => item.HasTotp === true);

    // Then filter by URL matching using shared logic
    const filteredItems = await filterItemsByUrl(itemsWithTotp.filter(isSuggested), sender.pageUrl, message.pageTitle, message.matchingMode);

    // Prioritize recently selected item for multi-step login flows
    const rootDomain = await extractRootDomainFromUrl(sender.pageUrl);
    const prioritized = await prioritizeRecentlySelectedItem(filteredItems, rootDomain, itemsWithTotp);

    return { success: true, items: prioritized.items.map(toAutofillSummary), recentlySelected: prioritized.recentlySelected };
  } catch (error) {
    logFailure('Error getting items with TOTP', error);
    return { success: false, error: formatErrorWithCode(await t('common.errors.unknownError'), AppErrorCode.ITEM_READ_FAILED) };
  }
}

/**
 * Search items that have TOTP codes by search term.
 * Used for TOTP autofill popup search functionality.
 *
 * @param message - Search parameters: searchTerm
 */
export async function handleSearchItemsWithTotp(
  message: { searchTerm: string }
): Promise<ItemsResponse> {
  const encryptionKey = await handleGetEncryptionKey();

  if (!encryptionKey) {
    return { success: false, error: formatErrorWithCode(await t('common.errors.vaultIsLocked'), AppErrorCode.VAULT_LOCKED) };
  }

  try {
    const sqliteClient = await createVaultSqliteClient();
    const allItems = sqliteClient.items.getAll();

    // Filter to only items with TOTP codes
    const itemsWithTotp = allItems.filter((item: Item) => item.HasTotp === true);

    // Then search using shared logic
    const searchResults = filterItemsBySearchTerm(itemsWithTotp, message.searchTerm);

    return { success: true, items: searchResults.map(toAutofillSummary) };
  } catch (error) {
    logFailure('Error searching items with TOTP', error);
    return { success: false, error: formatErrorWithCode(await t('common.errors.unknownError'), AppErrorCode.ITEM_READ_FAILED) };
  }
}

/**
 * Generate the current TOTP code for each item, for the in-page live preview. The secrets stay in the background.
 *
 * @param message - The items to generate codes for; the result is keyed by `scopedKey(ManifestId, Id)`
 */
export async function handleGetTotpCodes(
  message: { items: ItemRef[] }
): Promise<{ success: boolean; codes?: Record<string, TotpCodePreview>; error?: string }> {
  const encryptionKey = await handleGetEncryptionKey();

  if (!encryptionKey) {
    return { success: false, error: formatErrorWithCode(await t('common.errors.vaultIsLocked'), AppErrorCode.VAULT_LOCKED) };
  }

  try {
    const sqliteClient = await createVaultSqliteClient();
    const codes: Record<string, TotpCodePreview> = {};

    for (const item of message.items) {
      const totpCode = sqliteClient.items.getTotpCodesForItem(item)[0];
      const code = totpCode ? await generateTotpCode(totpCode.SecretKey, totpCode) : null;
      if (code) {
        codes[scopedKey(item.ManifestId, item.Id)] = { Code: code, Period: normalizeTotpPeriod(totpCode.Period) };
      }
    }

    return { success: true, codes };
  } catch (error) {
    logFailure('Error generating TOTP codes', error);
    return { success: false, error: formatErrorWithCode(await t('common.errors.unknownError'), AppErrorCode.ITEM_READ_FAILED) };
  }
}

/**
 * Generate a TOTP code for a specific item.
 * Used by content script to fill TOTP fields; with `autofill` the pick is recorded for the sender's page.
 *
 * @param message - The item ID to generate TOTP code for
 * @param sender - The sending frame.
 */
export async function handleGenerateTotpCode(
  message: { itemId: string; manifestId: string; autofill?: boolean; confirm?: boolean },
  sender: AutofillSender
): Promise<{ success: boolean; code?: string; error?: string; cancelled?: boolean }> {
  const encryptionKey = await handleGetEncryptionKey();

  if (!encryptionKey) {
    return { success: false, error: formatErrorWithCode(await t('common.errors.vaultIsLocked'), AppErrorCode.VAULT_LOCKED) };
  }

  try {
    const sqliteClient = await createVaultSqliteClient();
    const totpCodes = sqliteClient.items.getTotpCodesForItem({ Id: message.itemId, ManifestId: message.manifestId });

    if (totpCodes.length === 0) {
      return { success: false, error: 'No TOTP codes found for this item' };
    }

    // Filling a code into a page takes the same approval as filling a password.
    if (message.autofill) {
      const item = sqliteClient.items.getById({ Id: message.itemId, ManifestId: message.manifestId });
      if (!item || !sender.pageUrl) {
        return { success: false, error: formatErrorWithCode(await t('common.errors.unknownError'), AppErrorCode.ITEM_READ_FAILED) };
      }

      const listedItems = sqliteClient.items.getAll().filter((other) => other.HasTotp === true);
      if (await getFillApproval(item, sender.pageUrl, sender.tabId, message.confirm === true, listedItems) === null) {
        return { success: false, cancelled: true };
      }
    }

    const code = await generateTotpCode(totpCodes[0].SecretKey, totpCodes[0]);
    if (!code) {
      return { success: false, error: formatErrorWithCode(await t('common.errors.unknownError'), AppErrorCode.ITEM_READ_FAILED) };
    }

    if (message.autofill) {
      await recordAutofill({ Id: message.itemId, ManifestId: message.manifestId }, sender);
    }

    return { success: true, code };
  } catch (error) {
    logFailure('Error generating TOTP code', error);
    return { success: false, error: formatErrorWithCode(await t('common.errors.unknownError'), AppErrorCode.ITEM_READ_FAILED) };
  }
}
