import { apiErrorCodeOf } from '../api/errors/ApiRequestError';
import { AppErrorCode, formatErrorWithCode } from '../api/errors/AppErrorCodes';

import { sharingErrorMessage, type SharingTranslate } from './SharingView';

import type { SharingResultBase } from '../sync/VaultSync';

/**
 * Error thrown by a failed sharing operation, carrying the message to show.
 */
export class SharingOperationError extends Error {}

/**
 * The message for a failure the sharing screens have no words for, with its code when it has one.
 * @param code - the error code.
 * @param t - the host's translation function.
 */
function unknownErrorMessage(code: string | null | undefined, t: SharingTranslate): string {
  const message = t('common.errors.unknownErrorTryAgain');
  return code ? `${message} [${code}]` : message;
}

/**
 * The message to show for a failed sharing action.
 * @param error - the error thrown by the call.
 * @param t - the host's translation function.
 */
export function sharingFailureMessage(error: unknown, t: SharingTranslate): string {
  if (error instanceof SharingOperationError) {
    return error.message;
  }

  const code = apiErrorCodeOf(error);
  return sharingErrorMessage(code, t) ?? unknownErrorMessage(code, t);
}

/**
 * Throw the error a failed sharing operation stands for.
 * @param result - what the operation returned.
 * @param t - the host's translation function.
 */
export function unwrapSharingResult(result: SharingResultBase, t: SharingTranslate): void {
  if (result.success) {
    return;
  }

  if (result.vaultUpgradeRequired) {
    throw new SharingOperationError(t('content.vaultUpgradeRequired'));
  }

  if (result.errorCode === AppErrorCode.VAULT_LOCKED) {
    throw new SharingOperationError(formatErrorWithCode(t('common.errors.vaultIsLocked'), AppErrorCode.VAULT_LOCKED));
  }

  const code = result.apiErrorCode ?? result.error ?? result.errorCode;
  throw new SharingOperationError(sharingErrorMessage(result.apiErrorCode, t) ?? unknownErrorMessage(code, t));
}
