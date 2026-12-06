import type { AutofillItemSummary } from '@/utils/types/messaging/ItemsResponse';

/**
 * The card values handed to a page for one fill; a frame only gets the parts it is allowed to have.
 */
export type CardFillData = {
  number?: string;
  cardholder?: string;
  expiryMonth?: string;
  expiryYear?: string;
  cvv?: string;
};

/**
 * What the card picker window shows: where the card would go, and the cards to choose from (last used first).
 */
export type CardFillPrompt = {
  /** Host of the page in the tab. */
  pageHost: string;
  /** Host of the frame that holds the payment form, when it is not the page itself. */
  frameHost?: string;
  cards: AutofillItemSummary[];
};

export type CardFillResponse = { success: boolean; card?: CardFillData; cancelled?: boolean; error?: string };
