import { multiManifestRendering } from '@aliasvault/client/sharing/MultiManifestRendering';
import { SharingOperationError, sharingFailureMessage, unwrapSharingResult } from '@aliasvault/client/sharing/SharingErrors';
import { SharingService } from '@aliasvault/client/sharing/SharingService';
import { describeMemberAccess, hasOtherPeople, holdsManifestKey, invitablePeople, inviteeLabel, inviteLimitMessage, isGroupOwner, pendingInvitees, peopleHeading, roleLabel, sharingUsageLine, type SharedFolder } from '@aliasvault/client/sharing/SharingView';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import AlertMessage from '@/entrypoints/popup/components/AlertMessage';
import ConfirmDeleteModal from '@/entrypoints/popup/components/Dialogs/ConfirmDeleteModal';
import Modal from '@/entrypoints/popup/components/Dialogs/Modal';
import ModalWrapper from '@/entrypoints/popup/components/Dialogs/ModalWrapper';
import FolderIcon from '@/entrypoints/popup/components/Folders/FolderIcon';
import Icon from '@/entrypoints/popup/components/Icons/Icon';
import InlineSpinner from '@/entrypoints/popup/components/InlineSpinner';
import AccountFingerprint from '@/entrypoints/popup/components/Sharing/AccountFingerprint';
import InviteMemberWizard, { type AccountLookupResult } from '@/entrypoints/popup/components/Sharing/InviteMemberWizard';
import { useCapabilityValues } from '@/entrypoints/popup/context/CapabilityContext';
import { useDb } from '@/entrypoints/popup/context/DbContext';
import { useWebApi } from '@/entrypoints/popup/context/WebApiContext';
import { usePasswordConfirmedAction } from '@/entrypoints/popup/hooks/usePasswordConfirmedAction';
import { type SharedFolders } from '@/entrypoints/popup/hooks/useSharedFolders';

import { logFailure } from '@/utils/Diagnostics';
import { sendMessage } from '@/utils/messaging/ExtensionMessaging';

import type { Folder, FolderRef } from '@aliasvault/client/database/repositories/FolderRepository';
import type { GroupMemberInfo, SentManifestInvitation } from '@aliasvault/models/webapi';

const PRIMARY_BUTTON_CLASS = 'px-3 py-1.5 text-sm rounded-md bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white';
const SECONDARY_BUTTON_CLASS = 'px-3 py-1.5 text-sm rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50';
const SMALL_DANGER_CLASS = 'shrink-0 px-2 py-1 text-sm rounded-md text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 disabled:opacity-50';

type SharedFolderAccessModalProps = {
  /** The top-level folder: a personal one (shared on the first invitation) or a shared one. */
  folder: Pick<Folder, 'Id' | 'ManifestId' | 'Name'>;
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
  const { askPassword, passwordModal } = usePasswordConfirmedAction();
  const [isRunning, setBusy] = useState(false);
  const busy = isRunning || shared.isRemoving;
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [isLimitShown, setIsLimitShown] = useState(false);
  /** The open invitation whose withdrawal waits for a confirmation. */
  const [invitationToWithdraw, setInvitationToWithdraw] = useState<SentManifestInvitation | null>(null);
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
  // A personal folder can always be shared; a shared folder takes an admin holding its key (and its overview loaded).
  const mayInvite = isShared ? current !== null && isGroupOwner(current.group) && holdsManifestKey(current.manifest, shared.myUserId) : true;
  const limitMessage = mayInvite ? inviteLimitMessage(current, shared.folders, capabilities, t) : null;
  const canInvite = mayInvite && !limitMessage;
  const usageLine = mayInvite && !hasOthers ? sharingUsageLine(current, shared.folders, capabilities, t) : '';

  /**
   * Sync with the server, throwing when the sync failed.
   */
  const syncVault = async (): Promise<void> => {
    if (!(await sendMessage('VAULT_SYNC', {})).success) {
      throw new Error('The vault could not be synced');
    }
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

    // The background shares the folder, so it completes when the popup closes mid-flow.
    const result = await sendMessage('SHARING_SHARE_FOLDER', { folder: { Id: folder.Id, ManifestId: folder.ManifestId }, name: folder.Name });
    await loadStoredDatabase();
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
      unwrapSharingResult(await sendMessage('SHARING_INVITE', { groupId: target.group.groupId, manifestId: target.manifest.manifestId, userId, username }), t);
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
      const result = await sendMessage('SHARING_LOOKUP_FINGERPRINT', { groupId: current?.group.groupId, accountFingerprint: code });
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
   * Invite the account behind an account fingerprint, sharing a personal folder at this point; the sync engine checks its key against the fingerprint and certifies it.
   * @param code - the account fingerprint entered.
   * @param username - the username the lookup showed for it.
   */
  const inviteByFingerprint = async (code: string, username: string): Promise<void> => {
    try {
      const target = await ensureShared();
      const result = await sendMessage('SHARING_INVITE', { groupId: target.group.groupId, manifestId: target.manifest.manifestId, accountFingerprint: code, username });
      unwrapSharingResult(result, t);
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
   * Ask for confirmation, then for the master password, before taking a member's access away.
   * @param target - the shared folder.
   * @param member - the member losing access.
   */
  const revokeAccess = (target: SharedFolder, member: GroupMemberInfo): void => {
    askPassword({
      title: t('common.remove'),
      confirmMessage: t('sharing.revokeAccessConfirm', { username: member.username }),
      confirmText: t('common.remove'),
      /**
       * Run the action with the password proof.
       * @param answerChallenge - answers the SRP challenge.
       */
      perform: answerChallenge => withSpinner(() => SharingService.revokeAccess(webApi, target.group.groupId, target.manifest.manifestId, member.userId, answerChallenge)),
      /**
       * Sync the change in.
       */
      onDone: async () => {
        setError(null);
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
      confirmText: t('sharing.turnOffSharing'),
      description: t('sharing.turnOffSharingPasswordPrompt'),
      checkLocallyFirst: true,
      /**
       * Move the contents out in the background, then delete the empty shared folder with the password proof.
       * @param answerChallenge - answers the SRP challenge.
       */
      perform: answerChallenge => withSpinner(async () => {
        const result = await sendMessage('SHARING_MOVE_TO_PERSONAL_FOLDER', { manifestId, name: folder.Name });
        await loadStoredDatabase();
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
          logFailure('Failed to sync in the folder that is no longer shared', syncError);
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
      <ModalWrapper isOpen onClose={() => (isInviteOpen || isLimitShown || busy ? undefined : onClose())} title={t('sharing.folderSharingTitle')} showCloseButton>
        <p className="mb-3 flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-white">
          <FolderIcon isShared={isShared} className="w-5 h-5 text-primary-500" />
          <span className="truncate">{folder.Name}</span>
        </p>
        {/* While something runs (sharing, inviting, taking access away, turning sharing off) the content makes way for a spinner, as it does until the people load. */}
        {showSpinner && <InlineSpinner text={t('common.loading')} />}
        {/* Everything here needs the server, so without it only that is said: offline is a normal state, a server that does not answer is an error. */}
        {!showSpinner && isOffline && <p className="text-sm text-gray-500 dark:text-gray-400">{t('common.offlineMessage')}</p>}
        {!showSpinner && shared.isUnreachable && !isOffline && <AlertMessage type="error" message={t('common.errors.serverNotAvailable')} />}
        <div className={`space-y-3 ${showSpinner || shared.isUnreachable ? 'hidden' : ''}`}>
          {error && <AlertMessage type="error" message={error} />}
          {showInvitationSent && <AlertMessage type="success" message={t('sharing.invitationSent')} />}

          {!limitMessage && (!isShared || (current && !hasOthers)) && <p className="text-sm text-gray-600 dark:text-gray-400">{t('sharing.shareFolderHint')}</p>}

          {/* The people with access, with a + to invite more; only listed once anybody besides this account is in. */}
          {current && hasOthers && (
            <div className="overflow-hidden rounded-lg border border-gray-200 dark:border-gray-600">
              <div className="flex items-center justify-between gap-2 border-b border-gray-200 bg-gray-50 px-3 py-1.5 dark:border-gray-600 dark:bg-gray-700">
                <h4 className="text-sm font-medium text-gray-900 dark:text-white">{peopleHeading(current, capabilities, t)}</h4>
                {/* Grey once a limit is reached, when it explains the limit instead. */}
                {mayInvite && (
                  <button id="invite-someone-new" disabled={busy} onClick={() => limitMessage ? setIsLimitShown(true) : setIsInviteOpen(true)} title={t('sharing.invitePeople')} aria-label={t('sharing.invitePeople')} className={`p-1.5 rounded-md hover:bg-primary-500/10 dark:hover:bg-primary-900/30 disabled:opacity-50 ${limitMessage ? 'text-gray-400 dark:text-gray-500' : 'text-primary-600 dark:text-primary-400'}`}>
                    <Icon name="plus" className="w-4 h-4" />
                  </button>
                )}
              </div>
              <ul className="divide-y divide-gray-100 dark:divide-gray-700">
                {current.group.members.map(member => {
                  const access = describeMemberAccess(current.group, current.manifest, member, shared.myUserId);
                  return (
                    <li key={member.userId} className="flex items-center justify-between gap-2 px-3 py-1.5" data-person={member.username}>
                      <div className="min-w-0">
                        <p className="text-sm text-gray-900 dark:text-white truncate">{member.username}{access.isSelf && ` (${t('common.you')})`}</p>
                        <p className="text-sm text-gray-500 dark:text-gray-400">{roleLabel(member, t)}</p>
                      </div>
                      {access.canLeave && <button disabled={busy} onClick={() => shared.leaveFolder(current, onLeft)} className={SMALL_DANGER_CLASS}>{t('sharing.leaveSharedFolder')}</button>}
                      {access.canRevoke && <button disabled={busy} onClick={() => revokeAccess(current, member)} className={SMALL_DANGER_CLASS}>{t('common.remove')}</button>}
                    </li>
                  );
                })}
                {isGroupOwner(current.group) && pendingInvitees(current).map(invitation => (
                  <li key={invitation.id} className="flex items-center justify-between gap-2 px-3 py-1.5" data-person={invitation.inviteeUsername}>
                    <div className="min-w-0">
                      <p className="text-sm text-gray-900 dark:text-white truncate">{invitation.inviteeUsername}</p>
                      <p className="text-sm text-gray-500 dark:text-gray-400">{inviteeLabel(t)}</p>
                    </div>
                    <button
                      disabled={busy}
                      onClick={() => setInvitationToWithdraw(invitation)}
                      className={SMALL_DANGER_CLASS}
                    >
                      {t('common.withdraw')}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {limitMessage && !hasOthers && <p id="sharing-limit-reached" className="text-sm text-gray-600 dark:text-gray-400">{limitMessage}</p>}

          {/* While an invitation waits, the fingerprint the invitee types to accept it is at hand here too. */}
          {current && isGroupOwner(current.group) && pendingInvitees(current).length > 0 && shared.ownFingerprint && (
            <div className="space-y-1.5">
              <p className="text-sm text-gray-500 dark:text-gray-400">{t('sharing.pendingFingerprintTip')}</p>
              <AccountFingerprint code={shared.ownFingerprint} />
            </div>
          )}

          {/* Nobody else in yet (or still a personal folder): inviting is the one thing to do, so it is shown prominently. */}
          {mayInvite && !hasOthers && (canInvite || canTurnOff) && (
            <div className="flex flex-wrap items-center gap-2">
              {canInvite && (
                <button id="invite-someone-new" disabled={busy} onClick={() => setIsInviteOpen(true)} className={`${PRIMARY_BUTTON_CLASS} inline-flex items-center gap-1.5`}>
                  <Icon name="plus" className="w-4 h-4" />
                  {t('sharing.invitePeople')}
                </button>
              )}
              {current && canTurnOff && <button id="turn-off-sharing" disabled={busy} onClick={() => turnOffSharing(current)} className={SECONDARY_BUTTON_CLASS}>{t('sharing.turnOffSharing')}</button>}
            </div>
          )}

          {usageLine && <p id="sharing-usage" className="text-sm text-gray-500 dark:text-gray-400">{usageLine}</p>}
        </div>
      </ModalWrapper>

      <InviteMemberWizard
        isOpen={isInviteOpen}
        folderName={folder.Name}
        hasAliases={hasAliases}
        people={invitable}
        onLookup={lookup}
        onInvite={inviteByFingerprint}
        onInvitePerson={inviteKnown}
        onRemovePerson={removeKnown}
        onClose={() => setIsInviteOpen(false)}
      />

      {invitationToWithdraw && (
        <ConfirmDeleteModal
          isOpen
          onClose={() => setInvitationToWithdraw(null)}
          onConfirm={() => {
            setInvitationToWithdraw(null);
            void run(() => SharingService.withdrawInvitation(webApi, invitationToWithdraw.id));
          }}
          title={t('common.withdraw')}
          message={t('sharing.withdrawInvitationConfirm', { username: invitationToWithdraw.inviteeUsername })}
          confirmText={t('common.withdraw')}
        />
      )}

      {limitMessage && (
        <Modal
          isOpen={isLimitShown}
          onClose={() => setIsLimitShown(false)}
          onConfirm={() => setIsLimitShown(false)}
          title={t('sharing.limitReached')}
          message={limitMessage}
          confirmText={t('common.ok')}
          variant="warning"
        />
      )}

      {passwordModal}
    </>
  );
};

export default SharedFolderAccessModal;
