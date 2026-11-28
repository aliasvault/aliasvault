import { SrpAuthService } from './SrpAuthService';

import type { ChangeUsernameRequest, ChangeUsernameResponse, ChangeUsernameValidateRequest, PasswordChangeInitiateResponse } from '@aliasvault/models/webapi';

/** The API calls a username change makes. */
export type UsernameChangeApi = {
  get<T>(endpoint: string): Promise<T>;
  post<TRequest, TResponse>(endpoint: string, data: TRequest, parseJson?: boolean): Promise<TResponse>;
};

/** Derives the SRP password hash of the master password under the challenge's salt and settings, the way the host derives keys. */
export type DeriveSrpPasswordHash = (challenge: PasswordChangeInitiateResponse) => Promise<string>;

/**
 * Changes the username of the logged-in account.
 */
export class UsernameChangeService {
  /**
   * Check a requested username before the change is confirmed.
   * @param webApi - the API client to use
   * @param newUsername - the requested username
   * @returns The username as the server will store it.
   * @throws {ApiRequestError} when it cannot be used, e.g. USERNAME_ALREADY_IN_USE, a format error or the change being refused.
   */
  public static async validateNewUsername(webApi: UsernameChangeApi, newUsername: string): Promise<string> {
    const response = await webApi.post<ChangeUsernameValidateRequest, ChangeUsernameResponse>('Auth/change-username/validate', { newUsername: SrpAuthService.normalizeUsername(newUsername) });
    return response.username;
  }

  /**
   * Change the username.
   * @param webApi - the API client to use
   * @param newUsername - the requested username
   * @param deriveSrpPasswordHash - derives the SRP password hash of the master password for the server's challenge
   * @returns The new username as the server stored it.
   * @throws {ApiRequestError} when the server refuses the change, e.g. PASSWORD_MISMATCH or USERNAME_ALREADY_IN_USE.
   */
  public static async changeUsername(webApi: UsernameChangeApi, newUsername: string, deriveSrpPasswordHash: DeriveSrpPasswordHash): Promise<string> {
    const challenge = await webApi.get<PasswordChangeInitiateResponse>('Auth/change-username/initiate');
    if (!challenge.srpIdentity) {
      throw new Error('The server did not send the SRP identity of the account');
    }

    const passwordHash = await deriveSrpPasswordHash(challenge);
    const proof = await SrpAuthService.deriveClientProof(challenge.salt, challenge.srpIdentity, passwordHash, challenge.serverEphemeral);
    const response = await webApi.post<ChangeUsernameRequest, ChangeUsernameResponse>('Auth/change-username', {
      newUsername: SrpAuthService.normalizeUsername(newUsername),
      clientPublicEphemeral: proof.clientPublicEphemeral,
      clientSessionProof: proof.clientSessionProof,
    });
    return response.username;
  }
}
