import { multiManifestRendering } from '@aliasvault/client/sharing/MultiManifestRendering';
import { moveToPersonalFolder, shareFolder, type FolderMoves, type ISharedFolderHost } from '@aliasvault/client/sharing/SharedFolderFlow';
import { SharingOperationError, sharingFailureMessage, unwrapSharingResult } from '@aliasvault/client/sharing/SharingErrors';
import { SharingService } from '@aliasvault/client/sharing/SharingService';
import { describeMemberAccess, hasOtherPeople, holdsManifestKey, invitablePeople, inviteeLabel, inviteLimitMessage, isGroupOwner, pendingInvitees, peopleHeading, roleLabel, sharingUsageLine, type SharedFolder } from '@aliasvault/client/sharing/SharingView';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import AlertMessageError from '@/components/alerts/AlertMessageError';
import AlertMessageSuccess from '@/components/alerts/AlertMessageSuccess';
import FolderIcon from '@/components/folders/FolderIcon';
import RingLoadingIndicator from '@/components/loading/RingLoadingIndicator';
import AccountFingerprint from '@/components/settings/AccountFingerprint';
import InviteMemberWizard, { type AccountLookupResult } from '@/components/settings/InviteMemberWizard';
import Button from '@/components/shared/Button';
import ConfirmModal from '@/components/shared/ConfirmModal';
import FormModal from '@/components/shared/FormModal';
import Icon from '@/components/shared/Icon';
import SmallButton from '@/components/shared/SmallButton';
import { useCapabilityValues } from '@/context/CapabilityContext';
import { useConfirmModal } from '@/context/ConfirmModalContext';
import { useDb } from '@/context/DbContext';
import { useWebApi } from '@/context/WebApiContext';
import { usePasswordConfirmedAction } from '@/hooks/usePasswordConfirmedAction';
import { type SharedFolders } from '@/hooks/useSharedFolders';
import { useVaultMutate } from '@/hooks/useVaultMutate';
import { useVaultSync } from '@/hooks/useVaultSync';
import { vaultStore } from '@/vault/VaultStore';

import type { Folder, FolderRef } from '@aliasvault/client/database/repositories/FolderRepository';
import type { GroupMemberInfo, SentManifestInvitation } from '@aliasvault/models/webapi';

type SharedFolderAccessModalProps = {
  folder: Folder;
  shared: SharedFolders;
  /** Called once the folder became a shared one or a personal one again, with the folder it is shown as now. */
  onMoved: (ref: FolderRef) => void;
  /** Called once this account left the shared folder, which is gone from its vault. */
  onLeft: () => void;
  onClose: () => void;
};

/**
 * The people of a folder: who has access, inviting someone new by their account fingerprint or somebody verified before, and taking
 * access away. A personal folder becomes a shared folder on its first invitation, and stays one until its owner, once alone
 * in it, turns sharing off.
 */
const SharedFolderAccessModal: React.FC<SharedFolderAccessModalProps> = ({ folder, shared, onMoved, onLeft, onClose }) => {
  const isShared = multiManifestRendering.isVirtualFolder(folder);
  const { t } = useTranslation();
  const capabilities = useCapabilityValues();
  const webApi = useWebApi();
  const { loadStoredDatabase, isOffline } = useDb();
  const { syncVault } = useVaultSync();
  const { executeVaultMutationAsync } = useVaultMutate();
  const { showConfirmation } = useConfirmModal();
  const { askPassword, passwordModal } = usePasswordConfirmedAction();
  const [isRunning, setBusy] = useState(false);
  const busy = isRunning || shared.isRemoving;
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [isLimitShown, setIsLimitShown] = useState(false);
  const [hasAliases, setHasAliases] = useState(true);
  /** The person invited last, confirmed in the dialog while their invitation waits. */
  const [invitedUsername, setInvitedUsername] = useState<string | null>(null);
  // Who is in the folder changes on other devices too, so the dialog shows the server's current view when it opens.
  const { reload, hasAliases: checkAliases } = shared;
  useEffect(() => {
    void reload().finally(() => setIsLoading(false));
  }, [reload]);

  useEffect(() => {
    if (isInviteOpen) {
      void checkAliases(folder.ManifestId, isShared ? null : folder.Id).then(setHasAliases);
    }
  }, [isInviteOpen, checkAliases, folder.ManifestId, folder.Id, isShared]);

  const current = isShared ? shared.folders.find(candidate => candidate.manifest.manifestId.toLowerCase() === folder.ManifestId.toLowerCase()) ?? null : null;
  const showSpinner = busy || (isLoading && !shared.isUnreachable && isShared && !current);
  const others = shared.verifiedPeople.filter(person => person.userId !== shared.myUserId);
  const invitable = current ? invitablePeople(current, others) : others;
  const hasOthers = current !== null && hasOtherPeople(current, shared.myUserId);
  const showInvitationSent = !error && current !== null && pendingInvitees(current).some(invitation => invitation.inviteeUsername === invitedUsername);
  const canTurnOff = current !== null && isGroupOwner(current.group) && !hasOthers;
  const mayInvite = isShared ? current !== null && isGroupOwner(current.group) && holdsManifestKey(current.manifest, shared.myUserId) : true;
  const limitMessage = mayInvite ? inviteLimitMessage(current, shared.folders, capabilities, t) : null;
  const canInvite = mayInvite && !limitMessage;
  const usageLine = mayInvite && !hasOthers ? sharingUsageLine(current, shared.folders, capabilities, t) : '';

  /** What the shared folder flow needs from the web app. */
  const sharedFolderHost: ISharedFolderHost = {
    engine: vaultStore,
    /**
     * Sync with the server.
     */
    syncVault: () => syncVault(),
    /**
     * Run one change on the stored vault and wait for its push, which rolls the change back when it fails.
     * @param change - the change.
     */
    writeAndPush: async <T,>(change: (vault: FolderMoves) => Promise<T>): Promise<T> => {
      const client = await loadStoredDatabase();
      if (!client) {
        throw new Error('Vault is locked');
      }
      let result: T;
      await executeVaultMutationAsync(async () => {
        result = await change(client);
      });
      return result!;
    },
  };

  /**
   * Run one action, showing its error in the dialog, then reload what is shown.
   * @param action - the action to run.
   */
  const run = async (action: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (actionError) {
      setError(sharingFailureMessage(actionError, t));
    }
    await shared.reload();
    setBusy(false);
  };

  /**
   * The shared folder this folder is, turning a personal folder into one first (the wizard had the user confirm who it is
   * shared with): the shared folder is created with the folder's name, the folder's contents move into it, and the
   * personal folder is deleted.
   * @returns The shared folder.
   */
  const ensureShared = async (): Promise<SharedFolder> => {
    if (current) {
      return current;
    }
    if (isShared) {
      // A shared folder whose people have not loaded yet; never share it a second time.
      throw new Error('The shared folder has not loaded yet');
    }

    const result = await shareFolder(sharedFolderHost, { folder: { Id: folder.Id, ManifestId: folder.ManifestId }, name: folder.Name });
    unwrapSharingResult(result, t);
    const created = result.folder;
    if (!created) {
      throw new Error('The shared folder was not created');
    }
    const manifestId = created.manifest.manifestId.toLowerCase();
    onMoved({ Id: manifestId, ManifestId: manifestId });
    return created;
  };

  /**
   * Invite somebody verified before (picked in the wizard), sharing a personal folder at this point.
   * @param userId - the person to invite.
   * @param username - their username as shown.
   */
  const inviteKnown = async (userId: string, username: string): Promise<void> => {
    try {
      const target = await ensureShared();
      unwrapSharingResult(await vaultStore.inviteToSharedManifest({ groupId: target.group.groupId, manifestId: target.manifest.manifestId, userId, username }), t);
      await loadStoredDatabase();
      setInvitedUsername(username);
    } catch (inviteError) {
      throw new Error(sharingFailureMessage(inviteError, t));
    } finally {
      await shared.reload();
    }
  };

  /**
   * Remove somebody from the people verified before, which the wizard then no longer offers.
   * @param userId - the person to remove.
   */
  const removeKnown = async (userId: string): Promise<void> => {
    try {
      await SharingService.removeVerifiedPerson(webApi, userId);
    } catch (removeError) {
      throw new Error(sharingFailureMessage(removeError, t));
    }
    await shared.reload();
  };

  /**
   * Find the account behind an account fingerprint for the invite wizard, also before the folder is shared. Throws an error with the message to show.
   * @param code - the account fingerprint entered.
   */
  const lookup = async (code: string): Promise<AccountLookupResult> => {
    try {
      const result = await vaultStore.lookupAccountFingerprint({ groupId: current?.group.groupId, accountFingerprint: code });
      unwrapSharingResult(result, t);
      if (result.alreadyMember) {
        throw new SharingOperationError(t('sharing.errors.alreadyHasAccess'));
      }
      return { username: result.username ?? '' };
    } catch (lookupError) {
      throw new Error(sharingFailureMessage(lookupError, t));
    }
  };

  /**
   * Invite the account behind an account fingerprint, sharing a personal folder at this point, once the person is known and confirmed.
   * The sync engine checks their key against the fingerprint and certifies it.
   * @param code - the account fingerprint entered.
   * @param username - the username the lookup showed for it.
   */
  const inviteByFingerprint = async (code: string, username: string): Promise<void> => {
    try {
      const target = await ensureShared();
      unwrapSharingResult(await vaultStore.inviteToSharedManifest({ groupId: target.group.groupId, manifestId: target.manifest.manifestId, accountFingerprint: code, username }), t);
      setInvitedUsername(username);
    } catch (inviteError) {
      throw new Error(sharingFailureMessage(inviteError, t));
    } finally {
      await shared.reload();
    }
  };

  /**
   * Show the spinner while a password confirmed action runs and syncs in; a refused password takes it away again.
   * @param work - the action's work.
   */
  const withSpinner = async (work: () => Promise<void>): Promise<void> => {
    setBusy(true);
    try {
      await work();
    } catch (workError) {
      setBusy(false);
      throw workError;
    }
  };

  /**
   * Withdraw an open invitation, after a confirmation.
   * @param invitation - the invitation.
   */
  const withdrawInvitation = async (invitation: SentManifestInvitation): Promise<void> => {
    if (await showConfirmation(t('common.withdraw'), t('sharing.withdrawInvitationConfirm', { username: invitation.inviteeUsername }), t('common.withdraw'), t('common.cancel'))) {
      await run(() => SharingService.withdrawInvitation(webApi, invitation.id));
    }
  };

  /**
   * Ask for confirmation, then for the master password, before taking a member's access away.
   * @param target - the shared folder.
   * @param member - the member losing access.
   */
  const revokeAccess = async (target: SharedFolder, member: GroupMemberInfo): Promise<void> => {
    if (!await showConfirmation(t('common.remove'), t('sharing.revokeAccessConfirm', { username: member.username }), t('common.remove'), t('common.cancel'))) {
      return;
    }

    askPassword({
      title: t('common.remove'),
      /**
       * Run the action with the password proof.
       * @param answerChallenge - answers the SRP challenge.
       */
      perform: answerChallenge => withSpinner(() => SharingService.revokeAccess(webApi, target.group.groupId, target.manifest.manifestId, member.userId, answerChallenge)),
      /**
       * Sync the change in.
       */
      onDone: async () => {
        try {
          await syncVault();
          await loadStoredDatabase();
          await shared.reload();
        } catch (syncError) {
          setError(sharingFailureMessage(syncError, t));
        } finally {
          setBusy(false);
        }
      },
    });
  };

  /**
   * Ask for the master password, then turn a shared folder nobody else is in back into a personal one with its contents.
   * @param target - the shared folder.
   */
  const turnOffSharing = (target: SharedFolder): void => {
    const { groupId } = target.group;
    const { manifestId } = target.manifest;
    let personalFolder: FolderRef | undefined;

    setError(null);
    askPassword({
      title: t('sharing.turnOffSharing'),
      description: t('sharing.turnOffSharingPasswordPrompt'),
      checkLocallyFirst: true,
      /**
       * Move the contents out, then delete the empty shared folder with the password proof.
       * @param answerChallenge - answers the SRP challenge.
       */
      perform: answerChallenge => withSpinner(async () => {
        const result = await moveToPersonalFolder(sharedFolderHost, { manifestId, name: folder.Name });
        unwrapSharingResult(result, t);
        personalFolder = result.personalFolder;
        await SharingService.deleteSharedManifest(webApi, groupId, manifestId, answerChallenge, true);
      }),
      /**
       * Sync the change in and show the personal folder.
       */
      onDone: async () => {
        try {
          await syncVault();
          await loadStoredDatabase();
          await shared.reload();
        } catch (syncError) {
          console.error('Failed to sync in the folder that is no longer shared:', syncError);
        } finally {
          setBusy(false);
        }
        if (personalFolder) {
          onMoved(personalFolder);
        }
      },
    });
  };

  return (
    <>
      <FormModal
        isOpen
        title={t('sharing.folderSharingTitle')}
        showCloseButton
        showDefaultFooter={false}
        onClose={onClose}
      >
        <p className="mb-3 flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-white">
          <FolderIcon isShared={isShared} className="w-5 h-5 text-primary-500" />
          <span className="truncate">{folder.Name}</span>
        </p>
        {/* While something runs (sharing, inviting, taking access away, turning sharing off) the content makes way for a spinner, as it does until the people load. */}
        {showSpinner && <RingLoadingIndicator label={t('common.loading')} className="py-10" />}
        {/* Everything here needs the server, so without it only that is said: offline is a normal state, a server that does not answer is an error. */}
        {!showSpinner && isOffline && <p className="text-sm text-gray-500 dark:text-gray-400">{t('common.offlineMessage')}</p>}
        {!showSpinner && shared.isUnreachable && !isOffline && <AlertMessageError message={t('common.errors.serverNotAvailable')} hasTopMargin={false} />}
        <div className={`space-y-4 ${showSpinner || shared.isUnreachable ? 'hidden' : ''}`}>
          {error && <AlertMessageError message={error} hasTopMargin={false} />}
          {showInvitationSent && <AlertMessageSuccess message={t('sharing.invitationSent')} />}

          {!limitMessage && (!isShared || (current && !hasOthers)) && <p className="text-sm text-gray-600 dark:text-gray-400">{t('sharing.shareFolderHint')}</p>}

          {/* The people with access, with a + to invite more; only listed once anybody besides this account is in. */}
          {current && hasOthers && (
            <div className="overflow-hidden rounded-lg border border-gray-200 dark:border-gray-600">
              <div className="flex items-center justify-between gap-2 border-b border-gray-200 bg-gray-50 px-3 py-2 dark:border-gray-600 dark:bg-gray-700">
                <h4 className="text-sm font-medium text-gray-900 dark:text-white">{peopleHeading(current, capabilities, t)}</h4>
                {/* Grey once a limit is reached, when it explains the limit instead. */}
                {mayInvite && (
                  <button id="invite-someone-new" disabled={busy} onClick={() => limitMessage ? setIsLimitShown(true) : setIsInviteOpen(true)} title={t('sharing.invitePeople')} aria-label={t('sharing.invitePeople')} className={`p-1.5 rounded-md hover:bg-gray-200 dark:hover:bg-primary-900/30 disabled:opacity-50 ${limitMessage ? 'text-gray-400 dark:text-gray-500' : 'text-primary-600 dark:text-primary-400'}`}>
                    <Icon name="plus" className="w-5 h-5" />
                  </button>
                )}
              </div>
              <ul className="divide-y divide-gray-100 dark:divide-gray-700">
                {current.group.members.map(member => {
                  const access = describeMemberAccess(current.group, current.manifest, member, shared.myUserId);
                  return (
                    <li key={member.userId} className="flex items-center justify-between gap-2 px-3 py-2" data-person={member.username}>
                      <div className="min-w-0">
                        <p className="text-sm text-gray-900 dark:text-white truncate">{member.username}{access.isSelf && ` (${t('common.you')})`}</p>
                        <p className="text-sm text-gray-500 dark:text-gray-400">{roleLabel(member, t)}</p>
                      </div>
                      {access.canLeave && <SmallButton color="danger" isDisabled={busy} onClick={() => void shared.leaveFolder(current, onLeft)}>{t('sharing.leaveSharedFolder')}</SmallButton>}
                      {access.canRevoke && <SmallButton color="danger" isDisabled={busy} onClick={() => void revokeAccess(current, member)}>{t('common.remove')}</SmallButton>}
                    </li>
                  );
                })}
                {isGroupOwner(current.group) && pendingInvitees(current).map(invitation => (
                  <li key={invitation.id} className="flex items-center justify-between gap-2 px-3 py-2" data-person={invitation.inviteeUsername}>
                    <div className="min-w-0">
                      <p className="text-sm text-gray-900 dark:text-white truncate">{invitation.inviteeUsername}</p>
                      <p className="text-sm text-gray-500 dark:text-gray-400">{inviteeLabel(t)}</p>
                    </div>
                    <SmallButton color="danger" isDisabled={busy} onClick={() => void withdrawInvitation(invitation)}>{t('common.withdraw')}</SmallButton>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Next to a list of people the message opens from the +. */}
          {limitMessage && !hasOthers && <p id="sharing-limit-reached" className="text-sm text-gray-600 dark:text-gray-400">{limitMessage}</p>}

          {/* While an invitation waits, the fingerprint the invitee types to accept it is at hand here too. */}
          {current && isGroupOwner(current.group) && pendingInvitees(current).length > 0 && shared.ownFingerprint && (
            <div className="space-y-1.5">
              <p className="text-xs text-gray-500 dark:text-gray-400">{t('sharing.pendingFingerprintTip')}</p>
              <AccountFingerprint code={shared.ownFingerprint} className="w-full" />
            </div>
          )}

          {/* Nobody else in yet (or still a personal folder): inviting is the one thing to do, so it is shown prominently. */}
          {mayInvite && !hasOthers && (canInvite || canTurnOff) && (
            <div className="flex flex-wrap gap-2">
              {canInvite && (
                <Button id="invite-someone-new" isDisabled={busy} onClick={() => setIsInviteOpen(true)}>
                  <span className="inline-flex items-center gap-2"><Icon name="plus" className="w-4 h-4" />{t('sharing.invitePeople')}</span>
                </Button>
              )}
              {current && canTurnOff && <Button id="turn-off-sharing" color="outline" isDisabled={busy} onClick={() => turnOffSharing(current)}>{t('sharing.turnOffSharing')}</Button>}
            </div>
          )}

          {usageLine && <p id="sharing-usage" className="text-xs text-gray-500 dark:text-gray-400">{usageLine}</p>}
        </div>
      </FormModal>

      <InviteMemberWizard
        isOpen={isInviteOpen}
        folderName={folder.Name}
        hasAliases={hasAliases}
        onLookup={lookup}
        onInvite={inviteByFingerprint}
        people={invitable}
        onInvitePerson={inviteKnown}
        onRemovePerson={removeKnown}
        onClose={() => setIsInviteOpen(false)}
      />

      {limitMessage && isLimitShown && <ConfirmModal title={t('sharing.limitReached')} message={limitMessage} confirmText={t('common.ok')} variant="warning" onClose={() => setIsLimitShown(false)} />}

      {passwordModal}
    </>
  );
};

export default SharedFolderAccessModal;
