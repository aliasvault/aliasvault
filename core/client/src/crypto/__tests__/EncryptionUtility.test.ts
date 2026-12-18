import { describe, expect, it } from 'vitest';

import { EncryptionUtility } from '../EncryptionUtility';

/**
 * A new RSA-OAEP private key as a JWK string.
 */
async function generatePrivateJwk(modulusLength: number, publicExponent: number[]): Promise<string> {
  const pair = await crypto.subtle.generateKey({ name: 'RSA-OAEP', modulusLength, publicExponent: new Uint8Array(publicExponent), hash: 'SHA-256' }, true, ['encrypt', 'decrypt']);
  return JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey));
}

describe('EncryptionUtility.importPrivateKey', () => {
  it('imports a 2048-bit key with exponent 65537', async () => {
    const key = await EncryptionUtility.importPrivateKey(await generatePrivateJwk(2048, [1, 0, 1]));
    expect(key.type).toBe('private');
  });

  it('rejects another modulus size', async () => {
    await expect(EncryptionUtility.importPrivateKey(await generatePrivateJwk(1024, [1, 0, 1]))).rejects.toThrow('Unsupported RSA-OAEP key');
    await expect(EncryptionUtility.importPrivateKey(await generatePrivateJwk(3072, [1, 0, 1]))).rejects.toThrow('Unsupported RSA-OAEP key');
  });

  it('rejects another public exponent', async () => {
    await expect(EncryptionUtility.importPrivateKey(await generatePrivateJwk(2048, [3]))).rejects.toThrow('Unsupported RSA-OAEP key');
  });
});
