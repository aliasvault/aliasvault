import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ISharedFolderHost } from '../SharedFolderFlow';
import type { GroupOverviewResponse } from '@aliasvault/models/webapi';

const PERSONAL_FOLDER = { Id: 'folder', ManifestId: 'personal' };

/** A shared folder only its owner is in. */
const OVERVIEW = {
  userId: 'me',
  groups: [{ groupId: 'group', role: 'owner', members: [{ userId: 'me', username: 'me', role: 'owner' }], manifests: [{ manifestId: 'shared', memberUserIds: ['me'], pendingInvitations: [] }] }],
} as unknown as GroupOverviewResponse;

const EMAIL = { address: 'a@example.tld', sourceManifestId: 'any' };

let steps: string[];
let moveToPersonalFolder: typeof import('../SharedFolderFlow').moveToPersonalFolder;
let shareFolder: typeof import('../SharedFolderFlow').shareFolder;

/* eslint-disable jsdoc/require-jsdoc, @typescript-eslint/explicit-function-return-type */
/**
 * A host that records the order of the steps.
 * @param isPushed - whether changes reach the server.
 * @param aliasError - why the server refuses to move the aliases.
 * @param overview - the sharing overview the server serves.
 * @param hasContents - whether the shared folder turns out to hold the contents after a failed push.
 */
function createHost(isPushed: boolean, aliasError?: string, overview: GroupOverviewResponse = OVERVIEW, hasContents = false): ISharedFolderHost {
  return {
    engine: {
      createSharedManifest: async () => {
        steps.push('create');
        return { success: true, vaultUpgradeRequired: false, manifestId: 'shared' };
      },
      getSharingOverview: async () => ({ overview, invitationNames: {} }),
      transferEmailClaim: async ({ manifestId }: { manifestId: string }) => {
        steps.push(`aliases to ${manifestId}`);
        return { success: !aliasError, vaultUpgradeRequired: false, apiErrorCode: aliasError };
      },
    } as unknown as ISharedFolderHost['engine'],
    syncVault: async () => true,
    writeAndPush: async change => {
      const moveManifestToNewFolder = async () => {
        steps.push('contents to personal');
        return PERSONAL_FOLDER;
      };
      let isRead = false;
      const readContents = async () => {
        isRead = true;
        return hasContents;
      };
      const result = await change({ getPersonalManifestId: () => 'personal', folders: { getLoginEmails: async () => [EMAIL], hasContents: readContents, moveContentsToManifest: async () => 0, moveManifestToNewFolder } });
      if (!isPushed && !isRead) {
        throw new Error('Not pushed');
      }
      steps.push('push');
      return result;
    },
  };
}
/* eslint-enable jsdoc/require-jsdoc, @typescript-eslint/explicit-function-return-type */

beforeEach(async () => {
  steps = [];
  // The flow remembers unfinished attempts, so every test starts with a fresh module.
  vi.resetModules();
  ({ moveToPersonalFolder, shareFolder } = await import('../SharedFolderFlow'));
});

describe('moveToPersonalFolder', () => {
  it('moves the aliases and contents to a personal folder', async () => {
    const result = await moveToPersonalFolder(createHost(true), { manifestId: 'shared', name: 'Family' });
    expect(steps).toEqual(['aliases to personal', 'contents to personal', 'push']);
    expect(result.personalFolder).toEqual(PERSONAL_FOLDER);
  });

  it('moves nothing twice when it runs again because deleting the shared folder failed', async () => {
    await moveToPersonalFolder(createHost(true), { manifestId: 'shared', name: 'Family' });
    steps = [];
    const result = await moveToPersonalFolder(createHost(true), { manifestId: 'shared', name: 'Family' });
    expect(steps).toEqual(['push']);
    expect(result.personalFolder).toEqual(PERSONAL_FOLDER);
  });

  it('fails when the push failed', async () => {
    const result = await moveToPersonalFolder(createHost(false), { manifestId: 'shared', name: 'Family' });
    expect(result.success).toBe(false);
  });

  it('refuses while somebody else is in the folder', async () => {
    const [group] = OVERVIEW.groups;
    const overview = { ...OVERVIEW, groups: [{ ...group, members: [...group.members, { ...group.members[0], userId: 'other' }] }] };
    const result = await moveToPersonalFolder(createHost(true, undefined, overview), { manifestId: 'shared', name: 'Family' });
    expect(steps).toEqual([]);
    expect(result).toMatchObject({ success: false, apiErrorCode: 'SHARED_MANIFEST_IN_USE' });
  });

  it('stays shared when the aliases cannot move', async () => {
    const result = await moveToPersonalFolder(createHost(true, 'ALIAS_LIMIT_REACHED'), { manifestId: 'shared', name: 'Family' });
    expect(steps).toEqual(['aliases to personal']);
    expect(result).toMatchObject({ success: false, apiErrorCode: 'ALIAS_LIMIT_REACHED' });
  });
});

describe('shareFolder', () => {
  it('moves the aliases before the contents', async () => {
    const result = await shareFolder(createHost(true), { folder: PERSONAL_FOLDER, name: 'Family' });
    expect(steps).toEqual(['create', 'aliases to shared', 'push']);
    expect(result.folder?.manifest.manifestId).toBe('shared');
  });

  it('succeeds when the contents arrived although the push was reported as failed', async () => {
    const result = await shareFolder(createHost(false, undefined, OVERVIEW, true), { folder: PERSONAL_FOLDER, name: 'Family' });
    expect(result.success).toBe(true);
    expect(result.folder?.manifest.manifestId).toBe('shared');
  });

  it('fails when the push failed and the contents did not arrive', async () => {
    const result = await shareFolder(createHost(false), { folder: PERSONAL_FOLDER, name: 'Family' });
    expect(result.success).toBe(false);
  });

  it('uses the same shared folder when trying again after the aliases could not move', async () => {
    const refused = await shareFolder(createHost(true, 'ALIAS_LIMIT_REACHED'), { folder: PERSONAL_FOLDER, name: 'Family' });
    expect(refused).toMatchObject({ success: false, apiErrorCode: 'ALIAS_LIMIT_REACHED' });
    const result = await shareFolder(createHost(true), { folder: PERSONAL_FOLDER, name: 'Family' });
    expect(steps.filter(step => step === 'create')).toHaveLength(1);
    expect(result.success).toBe(true);
  });
});
