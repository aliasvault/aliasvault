import { multiManifestRendering } from '@aliasvault/client/sharing/MultiManifestRendering';
import { describeMemberAccess, hasOtherPeople, holdsManifestKey, invitablePeople, inviteeLabel, inviteLimitMessage, isGroupOwner, pendingInvitees, peopleHeading, roleLabel, sharingUsageLine, type SharedFolder } from '@aliasvault/client/sharing/SharingView';
import { moveToPersonalFolder, shareFolder, type ISharedFolderHost } from '@aliasvault/client/sharing/SharedFolderFlow';
import { sharingFailureMessage, SharingOperationError, unwrapSharingResult } from '@aliasvault/client/sharing/SharingErrors';
import { SharingService } from '@aliasvault/client/sharing/SharingService';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Platform, Pressable, StyleSheet, TouchableOpacity, View } from 'react-native';

import emitter from '@/utils/EventEmitter';
import { EngineOperations } from '@/utils/EngineOperations';

import { useColors } from '@/hooks/useColorScheme';
import { usePasswordConfirmedAction } from '@/hooks/usePasswordConfirmedAction';
import { type SharedFolders } from '@/hooks/useSharedFolders';
import { useVaultSync } from '@/hooks/useVaultSync';

import { TaskSheet, taskSheetRaisedColor } from '@/components/common/TaskSheet';
import { FolderIcon } from '@/components/folders/FolderIcon';
import { AccountFingerprint } from '@/components/sharing/AccountFingerprint';
import { InviteMemberWizard, type AccountLookupResult } from '@/components/sharing/InviteMemberWizard';
import { ThemedButton } from '@/components/themed/ThemedButton';
import { ThemedText } from '@/components/themed/ThemedText';
import { useCapabilityValues } from '@/context/CapabilityContext';
import { useDb } from '@/context/DbContext';
import { useDialog } from '@/context/DialogContext';
import { useWebApi } from '@/context/WebApiContext';

import type { Folder, FolderRef } from '@aliasvault/client/database/repositories/FolderRepository';
import type { GroupMemberInfo, SentManifestInvitation } from '@aliasvault/models/webapi';

interface ISharedFolderAccessModalProps {
  folder: Folder;
  shared: SharedFolders;
  onMoved: (ref: FolderRef) => void;
  onLeft: () => void;
  onClose: () => void;
}

/**
 * The people of a folder: who has access, inviting someone new by their account fingerprint or somebody verified before, and taking
 * access away. A personal folder becomes a shared folder on its first invitation, and stays one until its owner, once alone
 * in it, turns sharing off. Mounted while the sheet is open.
 */
export const SharedFolderAccessModal: React.FC<ISharedFolderAccessModalProps> = ({ folder, shared, onMoved, onLeft, onClose }) => {
  const isShared = multiManifestRendering.isVirtualFolder(folder);
  const { t } = useTranslation();
  const colors = useColors();
  const capabilities = useCapabilityValues();
  const webApi = useWebApi();
  const dbContext = useDb();
  const { syncVault, getSyncState } = useVaultSync();
  const { showAlert, showConfirm, showDialog } = useDialog();
  const runWithPassword = usePasswordConfirmedAction();
  const [isRunning, setBusy] = useState(false);
  const busy = isRunning || shared.isRemoving;
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [hasAliases, setHasAliases] = useState(true);
  /** The person invited last, confirmed in the dialog while their invitation waits. */
  const [invitedUsername, setInvitedUsername] = useState<string | null>(null);

  // Who is in the folder changes on other devices too, so the sheet shows the server's current view when it opens.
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

  /** What the shared folder flow needs from the mobile app. */
  const sharedFolderHost: ISharedFolderHost = {
    engine: EngineOperations,
    /**
     * Sync with the server.
     */
    syncVault: () => syncVault(),
    /**
     * Run one change, which the native store commits and marks dirty, then push it.
     * @param change - the change.
     */
    writeAndPush: async change => {
      if (!dbContext.sqliteClient) {
        throw new Error('Vault is locked');
      }
      const result = await change(dbContext.sqliteClient);
      await dbContext.refreshSyncState();
      // A sync also reports success while offline, so only a clean vault proves the change was pushed.
      if (!await syncVault() || (await getSyncState()).isDirty) {
        throw new Error('The vault change could not be pushed');
      }
      return result;
    },
  };

  /**
   * Run one action, showing its error in the sheet, then reload what is shown.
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
    emitter.emit('itemChanged');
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
      unwrapSharingResult(await EngineOperations.inviteToSharedManifest({ groupId: target.group.groupId, manifestId: target.manifest.manifestId, userId, username }), t);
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
      const result = await EngineOperations.lookupAccountFingerprint({ groupId: current?.group.groupId, accountFingerprint: code });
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
      const result = await EngineOperations.inviteToSharedManifest({ groupId: target.group.groupId, manifestId: target.manifest.manifestId, accountFingerprint: code, username });
      unwrapSharingResult(result, t);
      setInvitedUsername(username);
    } catch (inviteError) {
      throw new Error(sharingFailureMessage(inviteError, t));
    } finally {
      await shared.reload();
    }
  };

  /**
   * Open the invite wizard, on top of this sheet.
   */
  const openInviteWizard = (): void => {
    setError(null);
    setIsInviteOpen(true);
  };

  /**
   * Ask for the master password, then turn a shared folder nobody else is in back into a personal one with its contents.
   * @param target - the shared folder.
   */
  const turnOffSharing = async (target: SharedFolder): Promise<void> => {
    const { groupId } = target.group;
    const { manifestId } = target.manifest;
    const title = t('sharing.turnOffSharing');
    let personalFolder: FolderRef | undefined;

    setError(null);
    try {
      const done = await runWithPassword(title, t('sharing.turnOffSharingPasswordPrompt'), title, async answerChallenge => {
        setBusy(true);
        const result = await moveToPersonalFolder(sharedFolderHost, { manifestId, name: folder.Name });
        emitter.emit('itemChanged');
        unwrapSharingResult(result, t);
        personalFolder = result.personalFolder;
        await SharingService.deleteSharedManifest(webApi, groupId, manifestId, answerChallenge, true);
      });
      if (!done) {
        return;
      }
      await syncVault();
      emitter.emit('itemChanged');
      await shared.reload();
      if (personalFolder) {
        onMoved(personalFolder);
      }
    } catch (turnOffError) {
      setError(sharingFailureMessage(turnOffError, t));
    } finally {
      setBusy(false);
    }
  };

  /**
   * Withdraw an open invitation, after a confirmation.
   * @param invitation - the invitation.
   */
  const withdrawInvitation = (invitation: SentManifestInvitation): void => {
    showConfirm(t('common.withdraw'), t('sharing.withdrawInvitationConfirm', { username: invitation.inviteeUsername }), t('common.withdraw'), () => run(() => SharingService.withdrawInvitation(webApi, invitation.id)), { confirmStyle: 'destructive' });
  };

  /**
   * Ask for confirmation, then for the master password, before taking a member's access away.
   * @param target - the shared folder.
   * @param member - the member losing access.
   */
  const revokeAccess = (target: SharedFolder, member: GroupMemberInfo): void => {
    const title = t('common.remove');

    /**
     * Confirmed: ask for the password, then show a spinner while the change runs and syncs in.
     */
    const confirmed = async (): Promise<void> => {
      try {
        const done = await runWithPassword(title, t('auth.setup.passwordStep.masterPasswordPlaceholder'), title, async answerChallenge => {
          setBusy(true);
          await SharingService.revokeAccess(webApi, target.group.groupId, target.manifest.manifestId, member.userId, answerChallenge);
        });
        if (!done) {
          return;
        }
        await syncVault();
        emitter.emit('itemChanged');
        await shared.reload();
      } catch (removeError) {
        setError(sharingFailureMessage(removeError, t));
      } finally {
        setBusy(false);
      }
    };

    setError(null);
    showDialog(title, t('sharing.revokeAccessConfirm', { username: member.username }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: title, style: 'destructive', onPress: confirmed },
    ]);
  };

  const styles = StyleSheet.create({
    actionText: {
      color: colors.primary,
      fontSize: 14,
      fontWeight: '600',
    },
    actionTextDestructive: {
      color: colors.destructive,
    },
    banner: {
      alignItems: 'flex-start',
      borderRadius: 8,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 8,
      marginBottom: 12,
      padding: 12,
    },
    bannerError: {
      backgroundColor: colors.errorBackground,
      borderColor: colors.errorBorder,
    },
    bannerErrorText: {
      color: colors.errorText,
      flex: 1,
      fontSize: 14,
    },
    bannerSuccess: {
      backgroundColor: colors.toastSuccessBackground,
      borderColor: colors.toastSuccessBorder,
    },
    bannerSuccessText: {
      color: colors.text,
      flex: 1,
      fontSize: 14,
    },
    button: {
      marginTop: 12,
    },
    busyBox: {
      alignItems: 'center',
      gap: 12,
      paddingVertical: 24,
    },
    busyText: {
      color: colors.textMuted,
      fontSize: 14,
    },
    codeTip: {
      gap: 6,
      marginTop: 16,
    },
    disabled: {
      opacity: 0.5,
    },
    folderRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 10,
      marginBottom: 12,
    },
    hintText: {
      color: colors.textMuted,
      fontSize: 14,
    },
    inviteRow: {
      alignItems: 'center',
      borderTopColor: colors.accentBorder,
      borderTopWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      gap: 10,
      marginLeft: 16,
      minHeight: 48,
      paddingRight: 16,
    },
    inviteText: {
      color: colors.primary,
      flex: 1,
      fontSize: 16,
    },
    inviteTextDisabled: {
      color: colors.textMuted,
    },
    limitText: {
      marginTop: 8,
    },
    memberName: {
      color: colors.text,
      fontSize: 16,
    },
    memberRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 8,
      justifyContent: 'space-between',
      marginLeft: 16,
      paddingRight: 16,
      paddingVertical: 10,
    },
    memberRowSeparated: {
      borderTopColor: colors.accentBorder,
      borderTopWidth: StyleSheet.hairlineWidth,
    },
    memberText: {
      flex: 1,
    },
    mutedText: {
      color: colors.textMuted,
      fontSize: 13,
    },
    peopleList: {
      backgroundColor: taskSheetRaisedColor(colors),
      borderRadius: Platform.OS === 'ios' ? 12 : 16,
      overflow: 'hidden',
    },
    peopleTitle: {
      color: colors.textMuted,
      fontSize: 14,
      marginBottom: 6,
      paddingHorizontal: 16,
    },
    tipText: {
      color: colors.textMuted,
      fontSize: 14,
    },
    usageLine: {
      marginTop: 12,
    },
  });

  /**
   * One row of the people list, with whatever can be done about it on the right.
   */
  const renderRow = (key: string, name: string, detail: string, isFirst: boolean, action?: React.ReactNode): React.ReactNode => (
    <View key={key} style={[styles.memberRow, !isFirst && styles.memberRowSeparated]}>
      <View style={styles.memberText}>
        <ThemedText style={styles.memberName} numberOfLines={1}>{name}</ThemedText>
        <ThemedText style={styles.mutedText}>{detail}</ThemedText>
      </View>
      {action}
    </View>
  );

  /**
   * A text button on the right of a row.
   */
  const renderAction = (label: string, onPress: () => void, destructive: boolean = false): React.ReactNode => (
    <TouchableOpacity onPress={onPress} disabled={busy} style={busy && styles.disabled}>
      <ThemedText style={[styles.actionText, destructive && styles.actionTextDestructive]}>{label}</ThemedText>
    </TouchableOpacity>
  );

  /**
   * The people with access and the pending invitees as a grouped list, with a last row to invite more.
   */
  const renderPeople = (target: SharedFolder): React.ReactNode => (
    <View>
      <ThemedText style={styles.peopleTitle}>{peopleHeading(target, capabilities, t)}</ThemedText>
      <View style={styles.peopleList}>
        {target.group.members.map((member, index) => {
          const access = describeMemberAccess(target.group, target.manifest, member, shared.myUserId);
          return renderRow(member.userId, access.isSelf ? `${member.username} (${t('common.you')})` : member.username, roleLabel(member, t), index === 0, (
            <>
              {access.canLeave && renderAction(t('sharing.leaveSharedFolder'), () => shared.leaveFolder(target, onLeft), true)}
              {access.canRevoke && renderAction(t('common.remove'), () => revokeAccess(target, member), true)}
            </>
          ));
        })}
        {isGroupOwner(target.group) && pendingInvitees(target).map(invitation => renderRow(invitation.id, invitation.inviteeUsername, inviteeLabel(t), false, renderAction(t('common.withdraw'), () => withdrawInvitation(invitation), true)))}
        {/* Grey once a limit is reached, when it explains the limit instead. */}
        {mayInvite && (
          <Pressable style={({ pressed }) => Platform.OS === 'ios' && pressed && { backgroundColor: colors.accentBorder }} android_ripple={{ color: colors.accentBorder }} onPress={() => limitMessage ? showAlert(t('sharing.limitReached'), limitMessage) : openInviteWizard()} disabled={busy} accessibilityRole="button">
            <View style={styles.inviteRow}>
              <Ionicons name="add" size={22} color={limitMessage ? colors.textMuted : colors.primary} />
              <ThemedText style={[styles.inviteText, limitMessage && styles.inviteTextDisabled]}>{t('sharing.invitePeople')}</ThemedText>
            </View>
          </Pressable>
        )}
      </View>
    </View>
  );

  return (
    <>
      <TaskSheet isOpen onClose={onClose} busy={busy} title={t('sharing.folderSharingTitle')} scrollable testID="folder-people-sheet">
        <View style={styles.folderRow}>
          <FolderIcon isShared={isShared} size={20} color={colors.tint} />
          <ThemedText style={[styles.memberName, styles.memberText]} numberOfLines={1}>{folder.Name}</ThemedText>
        </View>
        {/* While something runs (sharing, inviting, taking access away, turning sharing off) the content makes way for a spinner, as it does until the people load. */}
        {showSpinner ? (
          <View style={styles.busyBox}>
            <ActivityIndicator color={colors.primary} />
            <ThemedText style={styles.busyText}>{t('common.loading')}</ThemedText>
          </View>
        ) : dbContext.isOffline ? (
          <ThemedText style={styles.hintText}>{t('common.offlineMessage')}</ThemedText>
        ) : shared.isUnreachable ? (
          <View style={[styles.banner, styles.bannerError]}>
            <Ionicons name="alert-circle" size={20} color={colors.errorText} />
            <ThemedText style={styles.bannerErrorText}>{t('common.errors.serverNotAvailable')}</ThemedText>
          </View>
        ) : (
          <View>
            {error && (
              <View style={[styles.banner, styles.bannerError]}>
                <Ionicons name="alert-circle" size={20} color={colors.errorText} />
                <ThemedText style={styles.bannerErrorText}>{error}</ThemedText>
              </View>
            )}
            {showInvitationSent && (
              <View style={[styles.banner, styles.bannerSuccess]}>
                <Ionicons name="checkmark-circle" size={20} color={colors.toastSuccessIcon} />
                <ThemedText style={styles.bannerSuccessText}>{t('sharing.invitationSent')}</ThemedText>
              </View>
            )}

            {!limitMessage && (!isShared || (current && !hasOthers)) && <ThemedText style={styles.hintText}>{t('sharing.shareFolderHint')}</ThemedText>}

            {/* The people with access; only listed once anybody besides this account is in. */}
            {current && hasOthers && renderPeople(current)}

            {/* Next to a list of people the message opens from the invite row. */}
            {limitMessage && !hasOthers && <ThemedText style={[styles.hintText, styles.limitText]}>{limitMessage}</ThemedText>}

            {/* While an invitation waits, the fingerprint the invitee types to accept it is at hand here too. */}
            {current && isGroupOwner(current.group) && pendingInvitees(current).length > 0 && shared.ownFingerprint && (
              <View style={styles.codeTip}>
                <ThemedText style={styles.tipText}>{t('sharing.pendingFingerprintTip')}</ThemedText>
                <AccountFingerprint code={shared.ownFingerprint} />
              </View>
            )}

            {/* Nobody else in yet (or still a personal folder): inviting is the one thing to do, so it is shown prominently. */}
            {canInvite && !hasOthers && (
              <ThemedButton title={t('sharing.invitePeople')} icon="add" onPress={openInviteWizard} style={styles.button} />
            )}
            {current && canTurnOff && (
              <ThemedButton title={t('sharing.turnOffSharing')} variant="secondary" onPress={() => void turnOffSharing(current)} style={styles.button} />
            )}

            {usageLine !== '' && <ThemedText style={[styles.tipText, styles.usageLine]}>{usageLine}</ThemedText>}
          </View>
        )}
      </TaskSheet>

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
    </>
  );
};

export default SharedFolderAccessModal;
