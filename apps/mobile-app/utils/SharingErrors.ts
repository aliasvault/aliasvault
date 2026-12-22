import { apiErrorCodeOf } from '@aliasvault/client/api/errors/ApiRequestError';
import { sharingText, sharingErrorMessage } from '@aliasvault/client/sharing/SharingView';

import type { NativeSharingResult } from '@/utils/SharingOperations';

/**
 * Error thrown by a failed sharing operation, carrying the message to show.
 */
export class SharingOperationError extends Error {}

/**
 * The message to show for a failed sharing action.
 * @param error - the error thrown by the call.
 * @param fallback - the message for an error the sharing screens have no words for.
 */
export function sharingFailureMessage(error: unknown, fallback: string): string {
  if (error instanceof SharingOperationError) {
    return error.message;
  }

  const code = apiErrorCodeOf(error);
  return sharingErrorMessage(code) ?? (code !== null ? `${fallback} [${code}]` : fallback);
}

/**
 * Throw the error a failed native sharing operation stands for.
 * @param result - what the operation returned.
 * @param fallback - the message for a failure without a more specific reason.
 */
export function unwrapSharingResult(result: NativeSharingResult, fallback: string): NativeSharingResult {
  if (result.success) {
    return result;
  }

  if (result.vaultUpgradeRequired) {
    throw new SharingOperationError(sharingText.errors.vaultUpgradeRequired);
  }

  const code = result.apiErrorCode ?? result.error;
  throw new SharingOperationError(sharingErrorMessage(result.apiErrorCode) ?? (code ? `${fallback} [${code}]` : fallback));
}
