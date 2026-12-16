import { derivePasskeyPrfOutput, hasPasskeyUnlock, loginWithPasskey, PASSKEY_PRF_SALT, unlockWithPasskey, type PasskeyLoginResult } from '@aliasvault/client/auth/PasskeyUnlock';
import { UnlockMethodCache } from '@aliasvault/client/auth/UnlockMethodCache';
import { VaultKeyService } from '@aliasvault/client/auth/VaultKeyService';
import { attestationToJson, createCredential, prfExtension, prfResult, WebAuthnNotSupportedError } from '@aliasvault/client/auth/WebAuthn';
import { rustCore } from '@aliasvault/client/rust/RustCore';
import { bytesToBase64, bytesToBase64Url } from '@aliasvault/client/utilities/Base64';
import { logExpected } from '@aliasvault/client/utilities/Diagnostics';
import { VaultKeyAlgorithm } from '@aliasvault/models/webapi';

import { vaultStore } from '@/vault/VaultStore';

import type { WebApiService } from '@aliasvault/client/api/WebApiService';
import type { SrpLoginService } from '@aliasvault/client/auth/SrpLoginService';
import type { SrpChallengeResponder } from '@aliasvault/client/sharing/SharingService';
import type {
  PasskeyUnlockEnrollRequest, PasskeyUnlockOptionsRequest, PasswordConfirmationChallenge, PasswordConfirmationRequest, UnlockMethod, UnlockMethodsResponse, WebAuthnOptionsResponse,
} from '@aliasvault/models/webapi';

/** What the passkey settings show before the unlock methods could be read. */
const NO_UNLOCK_METHODS: UnlockMethodsResponse = { revision: null, passkeysAvailable: false, methods: [] };

/**
 * Passkey unlock methods: a passkey's PRF output is its unlock key, and the Account Key encrypted with the KEK derived
 * from it is stored on the server next to the master password method. A passkey logs in and unlocks without the master
 * password. The sync engine caches every unlock method (see UnlockMethodCache), which a locked vault unlocks with.
 */
export const PasskeyUnlockService = {
  /**
   * Whether this browser has a cached passkey that can unlock the vault.
   */
  async isEnabled(): Promise<boolean> {
    return hasPasskeyUnlock();
  },

  /**
   * Read the unlock methods from the server into the cache and return them.
   */
  async list(webApi: WebApiService): Promise<UnlockMethodsResponse> {
    await UnlockMethodCache.refresh(webApi);
    return (await UnlockMethodCache.cachedUnlockMethods()) ?? NO_UNLOCK_METHODS;
  },

  /**
   * Create a passkey, encrypt the Account Key with its KEK and store both on the server. The server only hands out the
   * options to create the passkey with after a proof of the master password.
   * @param webApi - The API client
   * @param name - The name the user gave the passkey
   * @param answerChallenge - Answers the server's SRP challenge with the master password
   * @param onSecondPrompt - Resolves when the user is ready to use the authenticator a second time, which some need to give the PRF output
   * @throws {ApiRequestError} PASSWORD_MISMATCH when the master password is wrong
   */
  async enroll(webApi: WebApiService, name: string, answerChallenge: SrpChallengeResponder, onSecondPrompt: () => Promise<void>): Promise<UnlockMethodsResponse> {
    const accountKey = await VaultKeyService.getSessionAccountKey();
    if (!accountKey) {
      throw new Error('Vault is locked');
    }

    const challenge = await webApi.get<PasswordConfirmationChallenge>('UnlockMethod/passkey/initiate');
    const { options } = await webApi.post<PasskeyUnlockOptionsRequest, WebAuthnOptionsResponse>('UnlockMethod/passkey/options', await answerChallenge(challenge));
    const created = await createCredential(options, prfExtension(PASSKEY_PRF_SALT));
    const credentialId = bytesToBase64Url(new Uint8Array(created.rawId));
    let { supported, output } = prfResult(created);
    if (!supported) {
      throw new WebAuthnNotSupportedError();
    }
    if (!output) {
      // Some authenticators (YubiKey among them) only return the PRF output on an assertion, not on creation.
      await onSecondPrompt();
      ({ output } = await derivePasskeyPrfOutput(options.rp.id ?? window.location.hostname, [credentialId]));
    }

    const request: PasskeyUnlockEnrollRequest = {
      encryptedName: await rustCore().encryptUnlockMethodName(name, credentialId, accountKey),
      credential: attestationToJson(created),
      encryptedAccountKey: await rustCore().encryptAccountKeyWithUnlockKey(accountKey, bytesToBase64(output)),
      encryptedAccountKeyAlgorithm: VaultKeyAlgorithm.Aes256Gcm,
    };
    const methods = await webApi.post<PasskeyUnlockEnrollRequest, UnlockMethodsResponse>('UnlockMethod/passkey', request);
    await PasskeyUnlockService.refreshCache(webApi);
    return methods;
  },

  /**
   * Decrypt the names of the passkeys with the session Account Key, by unlock method id. A name that does not decrypt is left out.
   */
  async names(methods: UnlockMethod[]): Promise<Record<string, string>> {
    const accountKey = await VaultKeyService.getSessionAccountKey();
    const names: Record<string, string> = {};
    for (const method of methods) {
      if (!accountKey || !method.id || !method.encryptedName || !method.credentialId) {
        continue;
      }
      try {
        names[method.id] = await rustCore().decryptUnlockMethodName(method.encryptedName, method.credentialId, accountKey);
      } catch (err) {
        logExpected('Decrypting a passkey name failed', err);
      }
    }
    return names;
  },

  /**
   * Remove a passkey unlock method, confirmed with the master password.
   * @param webApi - The API client
   * @param id - The unlock method id
   * @param answerChallenge - Answers the server's SRP challenge with the master password
   * @throws {ApiRequestError} PASSWORD_MISMATCH when the master password is wrong
   */
  async remove(webApi: WebApiService, id: string, answerChallenge: SrpChallengeResponder): Promise<UnlockMethodsResponse> {
    const challenge = await webApi.get<PasswordConfirmationChallenge>('UnlockMethod/remove/initiate');
    const methods = await webApi.post<PasswordConfirmationRequest, UnlockMethodsResponse>(`UnlockMethod/${id}/remove`, await answerChallenge(challenge));
    await PasskeyUnlockService.refreshCache(webApi);
    return methods;
  },

  /**
   * Refresh the cached unlock methods after a change; when that fails, the next status check does it.
   */
  async refreshCache(webApi: WebApiService): Promise<void> {
    await UnlockMethodCache.refresh(webApi).catch(err => logExpected('Refreshing the unlock methods failed', err));
  },

  /**
   * Log in with a passkey: the server checks its signature and returns the session tokens; the passkey's PRF output is its
   * unlock key. The user picks the passkey in the browser prompt; no username is sent.
   * @param loginService - The login requests
   * @param rememberMe - Whether to request an extended token lifetime
   * @param signal - Cancels the login, closing the browser prompt when it is open
   */
  async login(loginService: SrpLoginService, rememberMe: boolean, signal?: AbortSignal): Promise<PasskeyLoginResult> {
    return loginWithPasskey(loginService, rememberMe, signal);
  },

  /**
   * Open the cached key chain with a cached passkey and put the Account Key in the session. A passkey of keys rotated
   * on another device fails here until the next status check drops it from the cache.
   */
  async unlock(): Promise<void> {
    await vaultStore.storeAccountKey(await unlockWithPasskey());
  },
};
