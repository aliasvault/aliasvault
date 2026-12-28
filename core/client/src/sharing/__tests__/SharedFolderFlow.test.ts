import { beforeEach, describe, expect, it } from 'vitest';

import { shareFolder, unshareFolder, type ISharedFolderHost } from '../SharedFolderFlow';

import type { GroupOverviewResponse } from '@aliasvault/models/webapi';

const PERSONAL_FOLDER = { Id: 'folder', ManifestId: 'personal' };

/** A shared folder only its owner is in. */
const OVERVIEW = {
  userId: 'me',
  groups: [{ groupId: 'group', role: 'owner', members: [{ userId: 'me', username: 'me', role: 'owner' }], manifests: [{ manifestId: 'shared', memberUserIds: ['me'], pendingInvitations: [] }] }],
} as unknown as GroupOverviewResponse;

const EMAIL = { address: 'a@example.tld', sourceManifestId: 'any' };

let steps: string[];

/* eslint-disable jsdoc/require-jsdoc, @typescript-eslint/explicit-function-return-type */
/**
 * A host that records the order of the steps.
 * @param isPushed - whether changes reach the server.
 * @param aliasError - why the server refuses to move the aliases.
 */
function createHost(isPushed: boolean, aliasError?: string): ISharedFolderHost {
  return {
    engine: {
      createSharedManifest: async () => ({ success: true, vaultUpgradeRequired: false, manifestId: 'shared' }),
      getSharingOverview: async () => ({ overview: OVERVIEW, invitationNames: {} }),
      transferEmailClaim: async ({ manifestId }: { manifestId: string }) => {
        steps.push(`aliases to ${manifestId}`);
        return { success: !aliasError, vaultUpgradeRequired: false, apiErrorCode: aliasError };
      },
    } as unknown as ISharedFolderHost['engine'],
    webApi: { post: async (path: string) => steps.push(path) } as unknown as ISharedFolderHost['webApi'],
    syncVault: async () => true,
    writeAndPush: async change => {
      const result = await change({ getPersonalManifestId: () => 'personal', folders: { getLoginEmails: async () => [EMAIL], moveContentsToManifest: async () => 0, moveManifestToNewFolder: async () => PERSONAL_FOLDER } });
      if (!isPushed) {
        throw new Error('Not pushed');
      }
      steps.push('push');
      return result;
    },
  };
}
/* eslint-enable jsdoc/require-jsdoc, @typescript-eslint/explicit-function-return-type */

beforeEach(() => {
  steps = [];
});

describe('unshareFolder', () => {
  it('deletes the shared manifest only after the move is pushed', async () => {
    const result = await unshareFolder(createHost(true), { manifestId: 'shared', name: 'Family' });
    expect(steps).toEqual(['aliases to personal', 'push', 'groups/group/manifests/shared/unshare']);
    expect(result.personalFolder).toEqual(PERSONAL_FOLDER);
  });

  it('keeps the shared manifest when the push failed', async () => {
    const result = await unshareFolder(createHost(false), { manifestId: 'shared', name: 'Family' });
    expect(steps).toEqual(['aliases to personal']);
    expect(result.success).toBe(false);
  });

  it('stays shared when the aliases cannot move', async () => {
    const result = await unshareFolder(createHost(true, 'ALIAS_LIMIT_REACHED'), { manifestId: 'shared', name: 'Family' });
    expect(steps).toEqual(['aliases to personal']);
    expect(result).toMatchObject({ success: false, apiErrorCode: 'ALIAS_LIMIT_REACHED' });
  });
});

describe('shareFolder', () => {
  it('moves the aliases before the contents', async () => {
    const result = await shareFolder(createHost(true), { folder: PERSONAL_FOLDER, name: 'Family' });
    expect(steps).toEqual(['aliases to shared', 'push']);
    expect(result.folder?.manifest.manifestId).toBe('shared');
  });

  it('takes the new shared folder away again when the aliases cannot move', async () => {
    const result = await shareFolder(createHost(true, 'ALIAS_LIMIT_REACHED'), { folder: PERSONAL_FOLDER, name: 'Family' });
    expect(steps).toEqual(['aliases to shared', 'groups/group/manifests/shared/unshare']);
    expect(result).toMatchObject({ success: false, apiErrorCode: 'ALIAS_LIMIT_REACHED' });
  });
});
