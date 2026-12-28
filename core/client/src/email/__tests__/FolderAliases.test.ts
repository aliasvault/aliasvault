import { describe, expect, it, vi } from 'vitest';

import { folderHasAliases } from '../FolderAliases';

/** A vault whose folder holds one login email. */
function vaultWith(address: string): Parameters<typeof folderHasAliases>[0] {
  return { folders: { getLoginEmails: vi.fn(async () => [{ address, sourceManifestId: 'shared' }]) } };
}

describe('folderHasAliases', () => {
  it('counts only addresses on the server\'s own domains', async () => {
    expect(await folderHasAliases(vaultWith('a@example.tld'), ['example.tld'], 'shared', null)).toBe(true);
    expect(await folderHasAliases(vaultWith('me@gmail.com'), ['example.tld'], 'shared', null)).toBe(false);
  });

  it('assumes aliases when the folder or the domains are unknown', async () => {
    expect(await folderHasAliases(null, ['example.tld'], 'shared', null)).toBe(true);
    expect(await folderHasAliases(vaultWith('me@gmail.com'), undefined, 'shared', null)).toBe(true);
  });
});
