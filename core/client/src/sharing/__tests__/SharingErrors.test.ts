import { describe, expect, it } from 'vitest';

import { ApiRequestError } from '../../api/errors/ApiRequestError';
import { AppErrorCode, formatErrorWithCode } from '../../api/errors/AppErrorCodes';
import { SharingOperationError, sharingFailureMessage, unwrapSharingResult } from '../SharingErrors';

import type { SharingResultBase } from '../../sync/VaultSync';

/**
 * The message a failed result is shown with.
 * @param result - the fields that differ from a plain failure.
 */
function messageOf(result: Partial<SharingResultBase>): string {
  try {
    unwrapSharingResult({ success: false, vaultUpgradeRequired: false, ...result }, key => key);
  } catch (error) {
    expect(error).toBeInstanceOf(SharingOperationError);
    return (error as Error).message;
  }
  throw new Error('The result did not throw');
}

describe('unwrapSharingResult', () => {
  it('lets a success through', () => {
    expect(() => unwrapSharingResult({ success: true, vaultUpgradeRequired: false }, key => key)).not.toThrow();
  });

  it('names a pending vault upgrade', () => {
    expect(messageOf({ vaultUpgradeRequired: true })).toBe('content.vaultUpgradeRequired');
  });

  it('names a locked vault with its code', () => {
    expect(messageOf({ errorCode: AppErrorCode.VAULT_LOCKED })).toBe(formatErrorWithCode('common.errors.vaultIsLocked', AppErrorCode.VAULT_LOCKED));
  });

  it('puts a known API error code into words', () => {
    expect(messageOf({ apiErrorCode: 'INVITATION_ALREADY_EXISTS' })).toBe('sharing.errors.alreadyHasAccess');
  });

  it('appends an unknown API error code, else the cause, else the error code to the fallback', () => {
    expect(messageOf({ apiErrorCode: 'NEW_CODE', error: 'cause' })).toBe('common.errors.unknownErrorTryAgain [NEW_CODE]');
    expect(messageOf({ error: 'cause', errorCode: AppErrorCode.UNKNOWN_ERROR })).toBe('common.errors.unknownErrorTryAgain [cause]');
    expect(messageOf({ errorCode: AppErrorCode.UNKNOWN_ERROR })).toBe(`common.errors.unknownErrorTryAgain [${AppErrorCode.UNKNOWN_ERROR}]`);
    expect(messageOf({})).toBe('common.errors.unknownErrorTryAgain');
  });
});

describe('sharingFailureMessage', () => {
  it('shows the message of a sharing error as-is', () => {
    expect(sharingFailureMessage(new SharingOperationError('Shown.'), key => key)).toBe('Shown.');
  });

  it('puts the API error code of a refused request into words, or appends it', () => {
    expect(sharingFailureMessage(new ApiRequestError(400, 'ACCOUNT_FINGERPRINT_IS_OWN'), key => key)).toBe('sharing.errors.fingerprintIsOwn');
    expect(sharingFailureMessage(new ApiRequestError(400, 'NEW_CODE'), key => key)).toBe('common.errors.unknownErrorTryAgain [NEW_CODE]');
  });

  it('falls back for any other error', () => {
    expect(sharingFailureMessage(new Error('internal detail'), key => key)).toBe('common.errors.unknownErrorTryAgain');
  });
});
