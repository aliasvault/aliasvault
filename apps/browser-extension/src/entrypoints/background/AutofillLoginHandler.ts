import { AppErrorCode, formatErrorWithCode } from '@aliasvault/client/api/errors/AppErrorCodes';
import { isSameItem, scopedKey, type ItemRef } from '@aliasvault/client/database/ItemRef';
import { applySearchFilter } from '@aliasvault/client/items/ItemFilters';
import { getItemTypeIcon } from '@aliasvault/client/items/ItemTypeRegistry';
import { generateTotpCode } from '@aliasvault/client/items/TotpUtility';
import { filterItems, AutofillMatchingMode, extractRootDomain } from '@aliasvault/client/rust/RustCore';
import { FieldKey, getFieldValue, getFieldValues, itemToCredential, itemTypeSupportsLoginAutofill, normalizeTotpPeriod, type Credential, type Item } from '@aliasvault/models/vault';

import { addPageUrlToItem, createVaultSqliteClient, handleGetEncryptionKey, handleRecordItemUsage, itemLogoSrc } from '@/entrypoints/background/VaultMessageHandler';
import { WindowPrompt } from '@/entrypoints/background/WindowPrompt';

import { logFailure } from '@/utils/Diagnostics';
import { LocalPreferencesService } from '@/utils/LocalPreferencesService';
import type { TotpCodePreview } from '@/utils/messaging/ExtensionMessaging';
import { RecentlySelectedItemService } from '@/utils/RecentlySelectedItemService';
import type { AutofillConfirmAnswer, AutofillConfirmation } from '@/utils/types/messaging/AutofillConfirmation';
import type { BoolResponse } from '@/utils/types/messaging/BoolResponse';
import type { AutofillItemSummary, ItemsResponse } from '@/utils/types/messaging/ItemsResponse';

import { t } from '@/i18n/StandaloneI18n';

const confirmPrompt = new WindowPrompt<AutofillConfirmation, AutofillConfirmAnswer>('/autofill/login-confirm', 'cancel');

/**
 * Where an autofill message came from, as reported by the browser.
 */
export type AutofillSender = {
  tabId?: number;
  pageUrl: string | null;
};

/**
 * Ask the user in an extension window, which the page cannot cover or click through, whether to fill an item into the page.
 * Resolves 'cancel' when the user cancels or closes the window, or when the same tab asks again.
 */
export function confirmAutofillInWindow(confirmation: AutofillConfirmation, tabId: number | undefined): Promise<AutofillConfirmAnswer> {
  return confirmPrompt.ask(confirmation, tabId);
}

/**
 * The details the confirmation window shows, or null for an unknown or answered request.
 */
export function handleGetAutofillConfirmation(data: { requestId: string }): AutofillConfirmation | null {
  return confirmPrompt.getDetails(data.requestId);
}

/**
 * Take the user's answer from the confirmation window and close it.
 */
export async function handleResolveAutofillConfirmation(data: { requestId: string; answer: AutofillConfirmAnswer }): Promise<BoolResponse> {
  const answer: AutofillConfirmAnswer = data.answer === 'link' || data.answer === 'fill' ? data.answer : 'cancel';
  return { success: await confirmPrompt.settle(data.requestId, answer) };
}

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
  if (!itemTypeSupportsLoginAutofill(item.ItemType)) {
    return false;
  }
  return [FieldKey.LoginUsername, FieldKey.LoginEmail, FieldKey.LoginPassword].some((key) => (getFieldValue(item, key) ?? '').trim() !== '');
}

/**
 * Whether an item carries an alias first or last name, so it has something to fill into the name fields of a form.
 */
function hasAliasName(item: Item): boolean {
  return [FieldKey.AliasFirstName, FieldKey.AliasLastName].some((key) => (getFieldValue(item, key) ?? '').trim() !== '');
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
 * Whether the item fills without asking: one of its URLs matches the page under the user's matching mode, or the user approved it on
 * this root domain within the last minute.
 */
async function matchesSenderPage(item: Item, pageUrl: string): Promise<boolean> {
  // An item without a URL only matches by name, which a look-alike domain can trigger; it needs the window, which can also link a URL.
  const hasUrl = getFieldValues(item, FieldKey.LoginUrl).some((url) => url.trim() !== '');
  const matchingMode = await LocalPreferencesService.getAutofillMatchingMode();
  if (hasUrl && (await filterItems([item], pageUrl, '', matchingMode)).length > 0) {
    return true;
  }

  const recentlySelected = await RecentlySelectedItemService.getRecentlySelected(await extractRootDomainFromUrl(pageUrl));
  return recentlySelected !== null && isSameItem(item, recentlySelected);
}

/**
 * Whether the item may be filled into the page. A matching pick goes through as-is; an item of another website, or a pick the
 * in-page popup could not verify (`confirm`), first needs the user's yes in an extension window the page cannot cover, which
 * can also add the page URL to the item.
 */
async function isFillApproved(item: Item, pageUrl: string, tabId: number | undefined, confirm: boolean): Promise<boolean> {
  const matchesPage = await matchesSenderPage(item, pageUrl);
  if (matchesPage && !confirm) {
    return true;
  }

  const answer = await confirmAutofillInWindow({
    itemName: item.Name ?? '',
    itemDetails: toAutofillSummary(item).Details,
    itemUrls: getFieldValues(item, FieldKey.LoginUrl),
    logoSrc: itemLogoSrc(item) ?? undefined,
    pageHost: new URL(pageUrl).hostname,
    matchesPage,
  }, tabId);

  // The vault may have been locked while the window was open.
  if (answer === 'cancel' || await handleGetEncryptionKey() === null) {
    return false;
  }

  if (answer === 'link' && !matchesPage) {
    await addPageUrlToItem(item, pageUrl);
  }
  return true;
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
 * Extract the root domain from a URL for recently-selected item scoping.
 * Uses root domain (e.g. `example.com` for both `accounts.example.com` and `login.example.com`)
 * so multi-step login flows that span subdomains still match.
 * @param url - The full URL
 * @returns The root domain, or the original URL if parsing fails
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
 * @param message - Filtering parameters: pageTitle, matchingMode, includeRecentlySelected, and onlyItemsWithAliasName to list only the items
 * that can fill a name field (the identity popup's alias tab)
 * @param sender - The sending frame; its URL is what items are matched against.
 */
export async function handleGetFilteredItems(
  message: { pageTitle: string, matchingMode?: string, includeRecentlySelected?: boolean, onlyItemsWithAliasName?: boolean },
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
    const allItems = sqliteClient.items.getAll().filter(canFillLoginForm).filter((item) => !message.onlyItemsWithAliasName || hasAliasName(item));
    const filteredItems = await filterItemsByUrl(allItems, sender.pageUrl, message.pageTitle, message.matchingMode);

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
 * @param message - Search parameters: searchTerm
 */
export async function handleGetSearchItems(
  message: { searchTerm: string }
) : Promise<ItemsResponse> {
  const encryptionKey = await handleGetEncryptionKey();

  if (!encryptionKey) {
    // E-202: Vault is locked
    return { success: false, error: formatErrorWithCode(await t('common.errors.vaultIsLocked'), AppErrorCode.VAULT_LOCKED) };
  }

  try {
    const sqliteClient = await createVaultSqliteClient();
    const allItems = sqliteClient.items.getAll().filter(canFillLoginForm);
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
): Promise<{ success: boolean; credential?: Credential; error?: string; cancelled?: boolean }> {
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

    if (!await isFillApproved(item, sender.pageUrl, sender.tabId, message.confirm === true)) {
      return { success: false, cancelled: true };
    }

    const { Id, ServiceName, Username, Password, Alias } = itemToCredential(item);

    await recordAutofill(item, sender);

    return { success: true, credential: { Id, ServiceName, Username, Password, Alias } };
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
    const allItems = sqliteClient.items.getAll();

    // Filter to only items with TOTP codes
    const itemsWithTotp = allItems.filter((item: Item) => item.HasTotp === true);

    // Then filter by URL matching using shared logic
    const filteredItems = await filterItemsByUrl(itemsWithTotp, sender.pageUrl, message.pageTitle, message.matchingMode);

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

      if (!await isFillApproved(item, sender.pageUrl, sender.tabId, message.confirm === true)) {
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
