import { WindowPrompt } from '@/entrypoints/background/WindowPrompt';

import type { AutofillConfirmAnswer, AutofillConfirmation } from '@/utils/types/messaging/AutofillConfirmation';
import type { BoolResponse } from '@/utils/types/messaging/BoolResponse';

const confirmPrompt = new WindowPrompt<AutofillConfirmation, AutofillConfirmAnswer>('/autofill/login-confirm', 'cancel');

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
