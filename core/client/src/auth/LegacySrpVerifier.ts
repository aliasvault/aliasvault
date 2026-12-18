import { DEFAULT_ENCRYPTION, LEGACY_ENCRYPTION_TYPE } from './SrpAuthService';

/*
 * Legacy SRP verifier handling after a login.
 *
 * An account from before 0.31.0 logs in with the legacy encryption type, and that same login replaces its verifier on
 * the server with one of the default type. A proof made right after that login is checked against the new verifier,
 * so it must use the default type as well.
 *
 * TODO: remove once all accounts have logged in on 0.31.0 or later.
 */

/**
 * The encryption type of the account's verifier after a login.
 * @param loginEncryptionType - the encryption type the login used
 * @param challengeEncryptionType - the encryption type the server reports after the login
 */
export function verifierTypeAfterLogin(loginEncryptionType: string, challengeEncryptionType: string): string {
  const verifierUpgraded = loginEncryptionType === LEGACY_ENCRYPTION_TYPE && challengeEncryptionType === DEFAULT_ENCRYPTION.type;
  return verifierUpgraded ? DEFAULT_ENCRYPTION.type : loginEncryptionType;
}
