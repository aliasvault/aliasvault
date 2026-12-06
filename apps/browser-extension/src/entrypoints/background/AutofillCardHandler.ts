import { AppErrorCode, formatErrorWithCode } from '@aliasvault/client/api/errors/AppErrorCodes';
import { isSameItem, type ItemRef } from '@aliasvault/client/database/ItemRef';
import { CredentialSortOrder } from '@aliasvault/client/database/repositories/SettingsRepository';
import { normalizeCardValue } from '@aliasvault/client/items/fieldRules/CreditCardRules';
import { sortItems } from '@aliasvault/client/items/ItemSort';
import { getItemSubtitle, getItemTypeIcon } from '@aliasvault/client/items/ItemTypeRegistry';
import { FieldKey, ItemTypes, getFieldValue, type Item } from '@aliasvault/models/vault';

import { createVaultSqliteClient, handleGetEncryptionKey, handleRecordItemUsage, itemLogoSrc } from '@/entrypoints/background/VaultMessageHandler';
import { WindowPrompt } from '@/entrypoints/background/WindowPrompt';

import { logFailure } from '@/utils/Diagnostics';
import { sendMessage } from '@/utils/messaging/ExtensionMessaging';
import type { BoolResponse } from '@/utils/types/messaging/BoolResponse';
import type { CardFillData, CardFillPrompt, CardFillResponse } from '@/utils/types/messaging/CardFill';

import { t } from '@/i18n/StandaloneI18n';

/**
 * The frame a card fill message came from, as reported by the browser.
 */
export type CardFillSender = {
  tabId?: number;
  frameId: number;
  frameUrl: string | null;
  tabUrl: string | null;
};

/**
 * A card the user approved for a tab.
 */
type ApprovedCardFill = {
  frameId: number;
  origin: string;
  card: CardFillData;
  expiresAt: number;
};

/** How long the other frames of a payment form can collect an approved card. */
const APPROVAL_TTL_MS = 5000;

const cardPrompt = new WindowPrompt<Omit<CardFillPrompt, 'cards'>, ItemRef | null>('/autofill/card', null);

/** The last approved card fill per tab. */
const approvedFills = new Map<number, ApprovedCardFill>();

/**
 * The URL of a frame a card may be filled into: https, or a loopback host for local development.
 */
function secureFrameUrl(frameUrl: string | null): URL | null {
  try {
    const url = frameUrl ? new URL(frameUrl) : null;
    const isLoopback = url !== null && url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
    return url && (url.protocol === 'https:' || isLoopback) ? url : null;
  } catch {
    return null;
  }
}

/**
 * The host of a URL, or '' when it does not parse.
 */
function hostOf(url: string | null): string {
  try {
    return url ? new URL(url).hostname : '';
  } catch {
    return '';
  }
}

/**
 * The fill values of a card item, in the stored formats (digits only, month 01-12, four digit year).
 */
function toCardFillData(item: Item): CardFillData {
  /**
   * One card field, normalized; an unreadable value is left out.
   */
  const value = (fieldKey: string): string | undefined => normalizeCardValue(fieldKey, getFieldValue(item, fieldKey) ?? '') || undefined;

  return {
    number: value(FieldKey.CardNumber),
    cardholder: value(FieldKey.CardCardholderName)?.trim() || undefined,
    expiryMonth: value(FieldKey.CardExpiryMonth),
    expiryYear: value(FieldKey.CardExpiryYear),
    cvv: value(FieldKey.CardCvv),
  };
}

/**
 * The card items of the vault, last used first.
 */
async function getCards(): Promise<Item[]> {
  return sortItems((await createVaultSqliteClient()).items.getAll().filter((item) => item.ItemType === ItemTypes.CreditCard), CredentialSortOrder.RecentlyUsedFirst);
}

/**
 * Let the user pick a card for the sender's payment form in an extension window, and hand the picked card to that frame.
 * A locked vault is unlocked in that same window.
 */
export async function handleRequestCardFill(sender: CardFillSender): Promise<CardFillResponse> {
  const frameUrl = secureFrameUrl(sender.frameUrl);
  if (!frameUrl || sender.tabId === undefined) {
    return { success: false, cancelled: true };
  }

  try {
    const pageHost = hostOf(sender.tabUrl) || frameUrl.hostname;
    const picked = await cardPrompt.ask({ pageHost, frameHost: frameUrl.hostname !== pageHost ? frameUrl.hostname : undefined }, sender.tabId);

    // The vault may have been locked while the window was open.
    if (!picked || !await handleGetEncryptionKey()) {
      return { success: false, cancelled: true };
    }

    const item = (await getCards()).find((card) => isSameItem(card, picked));
    if (!item) {
      return { success: false, error: formatErrorWithCode(await t('common.errors.unknownError'), AppErrorCode.ITEM_READ_FAILED) };
    }

    const card = toCardFillData(item);
    approvedFills.set(sender.tabId, { frameId: sender.frameId, origin: frameUrl.origin, card, expiresAt: Date.now() + APPROVAL_TTL_MS });
    void handleRecordItemUsage({ itemId: item.Id, manifestId: item.ManifestId, action: 'autofill' });

    // Tell the other frames of the tab that a card was approved.
    sendMessage('AUTOFILL_CARD_APPROVED', undefined, sender.tabId).catch(() => {
      // No other frame is listening.
    });

    return { success: true, card };
  } catch (error) {
    logFailure('Error filling card', error);
    return { success: false, error: formatErrorWithCode(await t('common.errors.unknownError'), AppErrorCode.ITEM_READ_FAILED) };
  }
}

/**
 * Hand a just approved card to another frame of the same tab: all of it to a frame of the origin that asked, the cardholder
 * name and expiry to the top frame, nothing to any other frame.
 */
export function handleGetApprovedCardFill(sender: CardFillSender): CardFillResponse {
  const approved = sender.tabId !== undefined ? approvedFills.get(sender.tabId) : undefined;
  const frameUrl = secureFrameUrl(sender.frameUrl);
  if (!approved || !frameUrl || Date.now() > approved.expiresAt || sender.frameId === approved.frameId) {
    return { success: false };
  }

  if (frameUrl.origin === approved.origin) {
    return { success: true, card: approved.card };
  }

  if (sender.frameId === 0) {
    const { cardholder, expiryMonth, expiryYear } = approved.card;
    return { success: true, card: { cardholder, expiryMonth, expiryYear } };
  }

  return { success: false };
}

/**
 * What the card picker window shows, or null for an unknown or answered request or a locked vault. The cards are read when
 * the window asks, so a window that was opened while the vault was locked gets them after the unlock.
 */
export async function handleGetCardFillPrompt(data: { requestId: string }): Promise<CardFillPrompt | null> {
  const details = cardPrompt.getDetails(data.requestId);
  if (!details || !await handleGetEncryptionKey()) {
    return null;
  }

  try {
    const cards = (await getCards()).map((item) => ({ Id: item.Id, ManifestId: item.ManifestId, Name: item.Name ?? '', LogoSrc: itemLogoSrc(item), TypeIcon: getItemTypeIcon(item), Details: getItemSubtitle(item) }));
    return { ...details, cards };
  } catch (error) {
    logFailure('Error reading cards', error);
    return null;
  }
}

/**
 * Take the picked card (or null for cancel) from the card picker window and close it.
 */
export async function handleResolveCardFillPrompt(data: { requestId: string; item: ItemRef | null }): Promise<BoolResponse> {
  return { success: await cardPrompt.settle(data.requestId, data.item ? { Id: data.item.Id, ManifestId: data.item.ManifestId } : null) };
}

/**
 * Forget the approved card of a closed tab.
 */
export function clearApprovedCardFill(tabId: number): void {
  approvedFills.delete(tabId);
}
