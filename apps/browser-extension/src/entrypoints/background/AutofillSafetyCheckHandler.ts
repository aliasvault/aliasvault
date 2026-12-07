import { WindowPrompt } from '@/entrypoints/background/WindowPrompt';

import type { AutofillSafetyCheckAnswer, AutofillSafetyCheckPrompt } from '@/utils/types/messaging/AutofillSafetyCheck';
import type { BoolResponse } from '@/utils/types/messaging/BoolResponse';

/**
 * Safety check window: asks the user to confirm a fill when the page may have covered the in-page popup, the item is for another
 * website, or the form is in a frame of another site.
 */
const safetyCheckPrompt = new WindowPrompt<AutofillSafetyCheckPrompt, AutofillSafetyCheckAnswer>('/autofill/safety-check', 'cancel');

/**
 * Ask the user in the safety check window whether to fill an item into the page.
 * Resolves 'cancel' when the user cancels or closes the window, or when the same tab asks again.
 */
export function askAutofillSafetyCheck(prompt: AutofillSafetyCheckPrompt, tabId: number | undefined): Promise<AutofillSafetyCheckAnswer> {
  return safetyCheckPrompt.ask(prompt, tabId);
}

/**
 * The details the safety check window shows, or null for an unknown or answered request.
 */
export function handleGetAutofillSafetyCheck(data: { requestId: string }): AutofillSafetyCheckPrompt | null {
  return safetyCheckPrompt.getDetails(data.requestId);
}

/**
 * Take the user's answer from the safety check window and close it.
 */
export async function handleResolveAutofillSafetyCheck(data: { requestId: string; answer: AutofillSafetyCheckAnswer }): Promise<BoolResponse> {
  const answer: AutofillSafetyCheckAnswer = data.answer === 'link' || data.answer === 'fill' ? data.answer : 'cancel';
  return { success: await safetyCheckPrompt.settle(data.requestId, answer) };
}
