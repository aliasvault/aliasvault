import { describe, expect, it } from 'vitest';

import { folderPermissions } from '../FolderPermissions';

import type { SharedFolder } from '../SharingView';

const PERSONAL = 'aaaaaaaa-0000-0000-0000-000000000001';
const SHARED = 'bbbbbbbb-0000-0000-0000-000000000002';

/**
 * A shared folder the viewer has the given role in.
 */
const sharedFolder = (role: string, memberUserIds: string[]): SharedFolder => ({ group: { role }, manifest: { manifestId: SHARED.toUpperCase(), memberUserIds } }) as unknown as SharedFolder;

/**
 * The sharing overview of the viewer `me`.
 */
const sharing = (folders: SharedFolder[] = [], isEnabled = true): Parameters<typeof folderPermissions>[1] => ({ isEnabled, isUnreachable: false, myUserId: 'me', folders });

const personalFolder = { Id: 'f1', ManifestId: PERSONAL, ParentFolderId: null };
const virtualFolder = { Id: SHARED, ManifestId: SHARED, ParentFolderId: null };

describe('folderPermissions', () => {
  it('lets a top-level personal folder be shared only while sharing is enabled', () => {
    expect(folderPermissions(personalFolder, sharing())).toMatchObject({ isVirtual: false, canShare: true, canEdit: true, canDelete: true });
    expect(folderPermissions(personalFolder, sharing([], false)).canShare).toBe(false);
  });

  it('never lets a subfolder be shared', () => {
    expect(folderPermissions({ ...personalFolder, ParentFolderId: 'f0' }, sharing())).toMatchObject({ canShare: false, canEdit: true, canDelete: true });
  });

  it('lets an owner who holds the key change a shared folder', () => {
    expect(folderPermissions(virtualFolder, sharing([sharedFolder('owner', ['me'])]))).toMatchObject({ isVirtual: true, canShare: true, canEdit: true, canDelete: true });
  });

  it('does not let an owner without the key rename a shared folder', () => {
    expect(folderPermissions(virtualFolder, sharing([sharedFolder('owner', ['other'])]))).toMatchObject({ canEdit: false, canDelete: true });
  });

  it('only lets a member open the people of a shared folder', () => {
    expect(folderPermissions(virtualFolder, sharing([sharedFolder('member', ['me'])]))).toMatchObject({ canShare: true, canEdit: false, canDelete: false });
  });

  it('allows no change to a shared folder before the overview has loaded', () => {
    expect(folderPermissions(virtualFolder, sharing())).toMatchObject({ shared: null, canEdit: false, canDelete: false });
  });

  it('keeps a shared folder from being changed while the server cannot be reached', () => {
    const offline = { ...sharing([sharedFolder('owner', ['me'])]), isUnreachable: true };
    expect(folderPermissions(virtualFolder, offline)).toMatchObject({ canShare: true, canEdit: false, canDelete: false });
    expect(folderPermissions(personalFolder, offline)).toMatchObject({ canEdit: true, canDelete: true });
  });
});
