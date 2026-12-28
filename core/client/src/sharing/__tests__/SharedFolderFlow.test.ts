import { beforeEach, describe, expect, it } from 'vitest';

import { unshareFolder, type ISharedFolderHost } from '../SharedFolderFlow';

import type { GroupOverviewResponse } from '@aliasvault/models/webapi';

const PERSONAL_FOLDER = { Id: 'folder', ManifestId: 'personal' };

/** A shared folder only its owner is in. */
const OVERVIEW = {
  userId: 'me',
  groups: [{ groupId: 'group', role: 'owner', members: [{ userId: 'me', username: 'me', role: 'owner' }], manifests: [{ manifestId: 'shared', memberUserIds: ['me'], pendingInvitations: [] }] }],
} as unknown as GroupOverviewResponse;

let steps: string[];

/* eslint-disable jsdoc/require-jsdoc, @typescript-eslint/explicit-function-return-type */
/**
 * A host that records the order of the steps.
 * @param isPushed - whether changes reach the server.
 */
function createHost(isPushed: boolean): ISharedFolderHost {
  return {
    engine: { getSharingOverview: async () => ({ overview: OVERVIEW, invitationNames: {} }) } as unknown as ISharedFolderHost['engine'],
    webApi: { post: async (path: string) => steps.push(path) } as unknown as ISharedFolderHost['webApi'],
    syncVault: async () => true,
    writeAndPush: async change => {
      const result = await change({ folders: { moveContentsToManifest: async () => 0, moveManifestToNewFolder: async () => PERSONAL_FOLDER } });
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
    expect(steps).toEqual(['push', 'groups/group/manifests/shared/unshare']);
    expect(result.personalFolder).toEqual(PERSONAL_FOLDER);
  });

  it('keeps the shared manifest when the push failed', async () => {
    const result = await unshareFolder(createHost(false), { manifestId: 'shared', name: 'Family' });
    expect(steps).toEqual([]);
    expect(result.success).toBe(false);
  });
});
