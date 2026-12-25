import { apiErrorMessage } from '../api/errors/ApiErrorMessage';
import { apiErrorCodeOf } from '../api/errors/ApiRequestError';
import { sharingText } from '../sharing/SharingView';

/** The API call the account deletion check makes. */
export type AccountDeletionApi = {
  authFetch<T>(endpoint: string, options?: RequestInit, parseJson?: boolean): Promise<T>;
};

/** The host's translation function. */
type Translate = (key: string, values: Record<string, string>) => string;

/**
 * Account deletion steps the clients share.
 */
export class AccountDeletionService {
  /**
   * Ask the server whether it would delete the account, so the user learns it before confirming with their password.
   * @param webApi - the API client to use
   * @param t - the host's translation function
   * @param fallback - the message for a refusal this client has no words for
   * @returns Why the server refuses, or null when it would delete the account or could not be asked (the deletion checks again).
   */
  public static async getRefusal(webApi: AccountDeletionApi, t: Translate, fallback: string): Promise<string | null> {
    try {
      await webApi.authFetch('auth/delete-account/check', { method: 'GET' }, false);
      return null;
    } catch (error) {
      return apiErrorCodeOf(error) ? AccountDeletionService.errorMessage(error, t, fallback) : null;
    }
  }

  /**
   * The message for a failed account deletion or deletion check.
   * @param error - the thrown error
   * @param t - the host's translation function
   * @param fallback - the message when the error has no known code
   */
  public static errorMessage(error: unknown, t: Translate, fallback: string): string {
    return apiErrorCodeOf(error) === 'ACCOUNT_DELETION_SHARED_MANIFESTS_IN_USE' ? sharingText.errors.accountDeletionBlocked : apiErrorMessage(error, t, fallback);
  }
}
