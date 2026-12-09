/**
 * SMS decryption: each message's symmetric key is wrapped to the vault's RSA-OAEP-256 delivery keys exactly like an
 * email's, so it is unwrapped with the same helpers, and the sender and body are AES-256-GCM decrypted with it.
 */
import { decryptText, resolveSymmetricKey } from '../email/EmailDecryption';
import { devWarn } from '../platform/Logger';

import type { EncryptionKey } from '@aliasvault/models/vault';
import type { SmsMessage } from '@aliasvault/models/webapi';

/**
 * Decrypts the sender and body of a page of SMS messages; each message's decryption keys name a public key by index
 * into `publicKeys`. A message that does not decrypt is skipped, so one unreadable record does not break the list.
 */
export async function decryptSmsList(messages: SmsMessage[], publicKeys: string[], encryptionKeys: EncryptionKey[]): Promise<SmsMessage[]> {
  const results = await Promise.all(messages.map(async (message): Promise<SmsMessage | null> => {
    try {
      const symmetricKey = await resolveSymmetricKey(message.decryptionKeys, publicKeys, encryptionKeys);
      return {
        ...message,
        from: await decryptText(message.from, symmetricKey),
        body: await decryptText(message.body, symmetricKey),
      };
    } catch (err) {
      devWarn(`[Sms] Skipping message ${message.id}, it could not be decrypted:`, err);
      return null;
    }
  }));

  return results.filter((message): message is SmsMessage => message !== null);
}
