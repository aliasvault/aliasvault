import type { ItemType } from '@aliasvault/models/vault';

/**
 * What the autofill safety check window shows about a fill the extension cannot be sure the user asked for.
 */
export type AutofillSafetyCheckPrompt = {
  itemType: ItemType;
  itemName: string;
  itemDetails: string;
  itemUrls: string[];
  logoSrc?: string;
  pageHost: string;
  matchesPage: boolean;
};

/**
 * The user's answer in the safety check window: fill and add the page URL to the item, only fill, or cancel.
 */
export type AutofillSafetyCheckAnswer = 'link' | 'fill' | 'cancel';
