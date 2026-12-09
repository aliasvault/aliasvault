import { describe, expect, it } from 'vitest';

import { EncryptionUtility } from '../../crypto/EncryptionUtility';
import { base64ToBytes, bytesToBase64 } from '../../utilities/Base64';
import { decryptSmsList } from '../SmsDecryption';

import type { EncryptionKey } from '@aliasvault/models/vault';
import type { SmsMessage } from '@aliasvault/models/webapi';

/**
 * A vault keypair in the vault's format: the private key as a JWK string, plus the public key string the server's
 * key table refers to.
 */
async function createVaultKey(): Promise<{ key: EncryptionKey; publicCryptoKey: CryptoKey }> {
  const pair = await crypto.subtle.generateKey({ name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['encrypt', 'decrypt']);
  const publicJwk = JSON.stringify(await crypto.subtle.exportKey('jwk', pair.publicKey));
  const privateJwk = JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey));
  return { key: { Id: crypto.randomUUID(), PublicKey: publicJwk, PrivateKey: privateJwk, IsPrimary: true }, publicCryptoKey: pair.publicKey };
}

/**
 * Encrypt a message the way the server does: fields with a fresh AES-256-GCM key, that key with RSA-OAEP.
 */
async function encryptMessage(id: number, from: string, body: string, publicCryptoKey: CryptoKey): Promise<SmsMessage> {
  const symmetricKey = bytesToBase64(crypto.getRandomValues(new Uint8Array(32)));
  /**
   * AES-256-GCM encrypt a field into base64 `IV | ciphertext | tag`.
   */
  const encryptField = async (value: string): Promise<string> => bytesToBase64(await EncryptionUtility.symmetricEncryptBytes(new TextEncoder().encode(value), symmetricKey));
  const wrappedKey = new Uint8Array(await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, publicCryptoKey, base64ToBytes(symmetricKey) as Uint8Array<ArrayBuffer>));

  return {
    id,
    to: '+15551234567',
    from: await encryptField(from),
    body: await encryptField(body),
    dateSystem: '2026-12-08T17:54:00Z',
    decryptionKeys: [{ keyIndex: 0, encryptedSymmetricKey: bytesToBase64(wrappedKey) }],
  };
}

describe('decryptSmsList', () => {
  it('decrypts the sender and body with the vault key the key table names', async () => {
    const { key, publicCryptoKey } = await createVaultKey();
    const message = await encryptMessage(1, '+15557654321', 'Your code is 123456 🎉', publicCryptoKey);

    const [decrypted] = await decryptSmsList([message], [key.PublicKey], [key]);

    expect(decrypted.from).toBe('+15557654321');
    expect(decrypted.body).toBe('Your code is 123456 🎉');
    expect(decrypted.to).toBe('+15551234567');
  });

  it('skips a message no key the caller holds can decrypt, keeping the rest', async () => {
    const mine = await createVaultKey();
    const other = await createVaultKey();
    const readable = await encryptMessage(1, '+15557654321', 'readable', mine.publicCryptoKey);
    const unreadable = await encryptMessage(2, '+15557654321', 'not for me', other.publicCryptoKey);

    const decrypted = await decryptSmsList([readable, { ...unreadable, decryptionKeys: [{ keyIndex: 1, encryptedSymmetricKey: unreadable.decryptionKeys[0].encryptedSymmetricKey }] }], [mine.key.PublicKey, other.key.PublicKey], [mine.key]);

    expect(decrypted.map(m => m.body)).toEqual(['readable']);
  });
});
