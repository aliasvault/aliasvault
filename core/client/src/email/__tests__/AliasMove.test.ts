import { describe, expect, it, vi } from 'vitest';

import { moveAliases, pendingItemMove } from '../AliasMove';

const alias = { address: 'a@example.tld', sourceManifestId: 'personal' };
const summary = { toMove: [], targetManifestId: 'shared', crossing: [], toShared: true, fromShared: false };

describe('pendingItemMove', () => {
  it('keeps only addresses on the server\'s own domains', () => {
    expect(pendingItemMove(summary, [alias, { ...alias, address: 'me@gmail.com' }], ['example.tld']).aliases).toEqual([alias]);
  });
});

describe('moveAliases', () => {
  it('moves the aliases to the manifest the items go to', async () => {
    const transfer = vi.fn(async () => ({ success: true, vaultUpgradeRequired: false }));
    expect(await moveAliases(transfer, { summary, aliases: [alias] }, key => key)).toBeNull();
    expect(transfer).toHaveBeenCalledWith({ manifestId: 'shared', aliases: [alias], withItems: true });
  });

  it('calls nothing without aliases', async () => {
    const transfer = vi.fn();
    expect(await moveAliases(transfer, { summary, aliases: [] }, key => key)).toBeNull();
    expect(transfer).not.toHaveBeenCalled();
  });

  it('says why nothing moved', async () => {
    expect(await moveAliases(async () => ({ success: false, vaultUpgradeRequired: false }), { summary, aliases: [alias] }, key => key)).toBe('common.errors.unknownErrorTryAgain');
    expect(await moveAliases(async () => ({ success: false, vaultUpgradeRequired: false, apiErrorCode: 'ALIAS_LIMIT_REACHED' }), { summary, aliases: [alias] }, key => key)).toBe('apiErrors.ALIAS_LIMIT_REACHED');
  });
});
