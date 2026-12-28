import { withAliasNotice } from '@aliasvault/client/email/FolderAliases';
import { isCompleteAccountFingerprint } from '@aliasvault/client/sharing/SharingView';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { useColors, useColorScheme } from '@/hooks/useColorScheme';

import { ConfirmCheckbox } from '@/components/common/ConfirmCheckbox';
import { TaskSheet, taskSheetRaisedColor } from '@/components/common/TaskSheet';
import { AccountFingerprintInput } from '@/components/sharing/AccountFingerprintInput';
import { StepProgress } from '@/components/ui/StepProgress';
import { useDialog } from '@/context/DialogContext';

/** The account an account fingerprint belongs to. */
export type AccountLookupResult = { username: string };

/** Somebody verified before, who can be invited without their account fingerprint. */
export type KnownPerson = {
  userId: string;
  username: string;
};

interface IInviteMemberWizardProps {
  isOpen: boolean;
  folderName: string;
  /** Whether the folder holds email aliases, whose emails the person can read too. */
  hasAliases: boolean;
  onLookup: (code: string) => Promise<AccountLookupResult>;
  onInvite: (code: string, username: string) => Promise<void>;
  people?: KnownPerson[];
  onInvitePerson?: (userId: string, username: string) => Promise<void>;
  onRemovePerson?: (userId: string) => Promise<void>;
  onClose: () => void;
}

const STEP_COUNT = 2;

/**
 * Two step wizard that picks somebody verified before or takes a new person's account fingerprint, then confirms who gets invited. It closes
 * once the invitation is sent; the folder's access sheet behind it shows the fingerprint the invitee needs.
 */
export const InviteMemberWizard: React.FC<IInviteMemberWizardProps> = ({ isOpen, folderName, hasAliases, onLookup, onInvite, people = [], onInvitePerson, onRemovePerson, onClose }) => {
  const { t } = useTranslation();
  const colors = useColors();
  /** The outline of a radio button that is not selected, as soft as on web. */
  const radioOutline = useColorScheme() === 'dark' ? colors.secondary : colors.accentBorder;
  const { showConfirm } = useDialog();
  const [step, setStep] = useState(1);
  const [code, setCode] = useState('');
  const [account, setAccount] = useState<AccountLookupResult | null>(null);
  /** The person verified before who was picked on the tab of people known. */
  const [selected, setSelected] = useState<KnownPerson | null>(null);
  /** Whether the fingerprint field for someone new is open instead of the list of people known. */
  const [isNewPerson, setIsNewPerson] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Whether the user ticked that the person gets full access. */
  const [isAccepted, setIsAccepted] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    if (isOpen) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset the wizard each time it opens
      setStep(1);
      setCode('');
      setAccount(null);
      setSelected(null);
      setIsNewPerson(false);
      setError(null);
    }
  }, [isOpen]);

  const trimmedCode = code.trim();
  const showsKnown = !isNewPerson && people.length > 0;
  /** The person picked, when the list of people known is open. */
  const person = showsKnown ? selected : null;
  const canContinue = showsKnown ? selected !== null : isCompleteAccountFingerprint(code);

  /**
   * Run one step's action, showing its error in the wizard.
   * @param action - the action to run.
   */
  const runStep = async (action: () => Promise<void>): Promise<void> => {
    setIsBusy(true);
    setError(null);
    try {
      await action();
    } catch (stepError) {
      setError(stepError instanceof Error ? stepError.message : t('common.errors.unknownErrorTryAgain'));
    } finally {
      setIsBusy(false);
    }
  };

  /**
   * Ask to confirm the person picked, or look the fingerprint up first and ask to confirm who it belongs to.
   */
  const lookup = (): Promise<void> => runStep(async () => {
    setAccount(person ? { username: person.username } : await onLookup(trimmedCode));
    setIsAccepted(false);
    setStep(2);
  });

  /**
   * Invite the person picked or the account behind the account fingerprint, then close.
   */
  const invite = (): Promise<void> => runStep(async () => {
    if (person && onInvitePerson) {
      await onInvitePerson(person.userId, person.username);
    } else {
      await onInvite(trimmedCode, account?.username ?? '');
    }
    onClose();
  });

  /**
   * Remove a person from the people known, once confirmed.
   * @param knownPerson - the person to remove.
   */
  const removePerson = (knownPerson: KnownPerson): void => {
    showConfirm(t('sharing.removePerson'), t('sharing.removePersonConfirm', { username: knownPerson.username }), t('common.remove'), () => void runStep(async () => {
      await onRemovePerson?.(knownPerson.userId);
      setSelected(previous => (previous?.userId === knownPerson.userId ? null : previous));
    }), { confirmStyle: 'destructive' });
  };

  /**
   * Close, unless a step is running.
   */
  const close = (): void => {
    if (!isBusy) {
      onClose();
    }
  };

  const styles = StyleSheet.create({
    bodyText: {
      color: colors.text,
      fontSize: 15,
      marginTop: 8,
    },
    buttonRow: {
      flexDirection: 'row',
      gap: 12,
      marginTop: 20,
    },
    disabled: {
      opacity: 0.6,
    },
    errorText: {
      color: colors.destructive,
      fontSize: 14,
      marginTop: 8,
    },
    hintText: {
      color: colors.textMuted,
      fontSize: 14,
      marginTop: 8,
    },
    newPersonOption: {
      borderStyle: 'dashed',
      gap: 10,
    },
    newPersonText: {
      color: colors.primary,
      flex: 1,
      fontSize: 15,
      fontWeight: '600',
    },
    invitee: {
      backgroundColor: taskSheetRaisedColor(colors),
      borderColor: colors.accentBorder,
      borderRadius: 10,
      borderWidth: 1,
      marginTop: 12,
      paddingHorizontal: 14,
      paddingVertical: 16,
    },
    inviteeName: {
      color: colors.text,
      fontSize: 20,
      fontWeight: '700',
      textAlign: 'center',
    },
    personName: {
      color: colors.text,
      flex: 1,
      fontSize: 15,
    },
    personOption: {
      alignItems: 'center',
      backgroundColor: taskSheetRaisedColor(colors),
      borderColor: colors.accentBorder,
      borderRadius: 8,
      borderWidth: 1,
      flexDirection: 'row',
      marginTop: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    personOptionSelected: {
      backgroundColor: colors.selectedRowBackground,
      borderColor: colors.primary,
    },
    personRemove: {
      padding: 10,
    },
    personRow: {
      paddingHorizontal: 0,
      paddingVertical: 0,
    },
    personSelect: {
      alignItems: 'center',
      flex: 1,
      flexDirection: 'row',
      gap: 10,
      paddingLeft: 12,
      paddingVertical: 10,
    },
    primaryButton: {
      alignItems: 'center',
      backgroundColor: colors.tint,
      borderRadius: 8,
      flex: 1,
      paddingVertical: 12,
    },
    primaryButtonText: {
      color: colors.white,
      fontSize: 16,
      fontWeight: '600',
    },
    secondaryButton: {
      alignItems: 'center',
      borderColor: colors.accentBorder,
      borderRadius: 8,
      borderWidth: 1,
      flex: 1,
      paddingVertical: 12,
    },
    secondaryButtonText: {
      color: colors.text,
      fontSize: 16,
      fontWeight: '500',
    },
    backLink: {
      alignItems: 'center',
      alignSelf: 'flex-start',
      flexDirection: 'row',
      gap: 2,
      marginBottom: 12,
      paddingVertical: 4,
    },
    backLinkText: {
      color: colors.textMuted,
      fontSize: 15,
      fontWeight: '500',
    },
    busyBox: {
      alignItems: 'center',
      gap: 12,
      paddingVertical: 24,
    },
    busyText: {
      color: colors.textMuted,
      fontSize: 14,
      textAlign: 'center',
    },
  });

  /**
   * One of the two buttons at the bottom of a step.
   */
  const renderButton = (label: string, onPress: () => void, isPrimary: boolean, enabled: boolean = true): React.ReactNode => (
    <TouchableOpacity style={[isPrimary ? styles.primaryButton : styles.secondaryButton, !enabled && styles.disabled]} onPress={onPress} disabled={!enabled}>
      <Text style={isPrimary ? styles.primaryButtonText : styles.secondaryButtonText}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <TaskSheet isOpen={isOpen} onClose={onClose} busy={isBusy} title={t('sharing.invitePeople')} scrollable testID="invite-wizard-sheet">
      <StepProgress step={step} total={STEP_COUNT} label={t('common.stepProgress', { current: step, total: STEP_COUNT })} />

      {/* While a step works (looking the fingerprint up, or sharing the folder and sending the invitation) its content makes way for a spinner. */}
      {isBusy && (
        <View style={styles.busyBox}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.busyText}>{t('common.loading')}</Text>
        </View>
      )}

      {step === 1 && !isBusy && (
        <View>
          {/* Somebody verified before needs no fingerprint, so they come first; someone new (and anybody on a new account) gets the fingerprint field. */}
          {showsKnown && (
            <View>
              {people.map(knownPerson => {
                const isSelected = selected?.userId === knownPerson.userId;
                return (
                  <View key={knownPerson.userId} style={[styles.personOption, styles.personRow, isSelected && styles.personOptionSelected]}>
                    <TouchableOpacity
                      style={styles.personSelect}
                      activeOpacity={0.7}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: isSelected }}
                      onPress={() => setSelected(knownPerson)}
                    >
                      <Ionicons name={isSelected ? 'radio-button-on' : 'radio-button-off'} size={22} color={isSelected ? colors.primary : radioOutline} />
                      <Text style={styles.personName} numberOfLines={1}>{knownPerson.username}</Text>
                    </TouchableOpacity>
                    {onRemovePerson && (
                      <TouchableOpacity style={styles.personRemove} onPress={() => removePerson(knownPerson)} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={`${t('sharing.removePerson')}: ${knownPerson.username}`}>
                        <Ionicons name="close" size={20} color={colors.textMuted} />
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })}
              {/* The last option opens the fingerprint field instead of being picked, so it looks like a way on rather than a person. */}
              <TouchableOpacity style={[styles.personOption, styles.newPersonOption]} onPress={() => setIsNewPerson(true)} activeOpacity={0.7} accessibilityRole="button" testID="invite-wizard-new-person">
                <Ionicons name="add" size={20} color={colors.primary} />
                <Text style={styles.newPersonText} numberOfLines={1}>{t('common.add')}</Text>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
          )}

          {!showsKnown && (
            <View>
              {people.length > 0 && (
                <TouchableOpacity style={styles.backLink} onPress={() => setIsNewPerson(false)} activeOpacity={0.7} accessibilityRole="button">
                  <Ionicons name="chevron-back" size={18} color={colors.textMuted} />
                  <Text style={styles.backLinkText}>{t('common.back')}</Text>
                </TouchableOpacity>
              )}
              <Text style={styles.hintText}>{t('sharing.inviteWizardFingerprintHint')}</Text>
              <AccountFingerprintInput value={code} onChange={setCode} autoFocus returnKeyType="next" onSubmitEditing={() => canContinue && void lookup()} />
            </View>
          )}
          {error && <Text style={styles.errorText}>{error}</Text>}
          <View style={styles.buttonRow}>
            {renderButton(t('common.cancel'), close, false)}
            {renderButton(t('common.next'), () => void lookup(), true, canContinue)}
          </View>
        </View>
      )}

      {step === 2 && !isBusy && (
        <View>
          <Text style={styles.bodyText}>{t('sharing.inviteWizardConfirm')}</Text>
          {/* The username is what the user checks here, so it stands out and is never cut off. */}
          <View style={styles.invitee}>
            <Text style={styles.inviteeName} testID="invite-wizard-username">{account?.username}</Text>
          </View>
          <ConfirmCheckbox isChecked={isAccepted} label={withAliasNotice(t('sharing.inviteWizardAccept', { folder: folderName }), 'sharing.fullAccessAliases', hasAliases, t)} onChange={setIsAccepted} />
          {error && <Text style={styles.errorText}>{error}</Text>}
          <View style={styles.buttonRow}>
            {renderButton(t('common.back'), () => setStep(1), false)}
            {renderButton(t('common.invite'), () => void invite(), true, isAccepted)}
          </View>
        </View>
      )}
    </TaskSheet>
  );
};

export default InviteMemberWizard;
