import { withAliasNotice } from '@aliasvault/client/email/FolderAliases';
import { isCompleteAccountFingerprint } from '@aliasvault/client/sharing/SharingView';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import ConfirmCheckbox from '@/entrypoints/popup/components/Dialogs/ConfirmCheckbox';
import ConfirmDeleteModal from '@/entrypoints/popup/components/Dialogs/ConfirmDeleteModal';
import ModalActions, { ModalButton } from '@/entrypoints/popup/components/Dialogs/ModalActions';
import ModalWrapper from '@/entrypoints/popup/components/Dialogs/ModalWrapper';
import Icon from '@/entrypoints/popup/components/Icons/Icon';
import InlineSpinner from '@/entrypoints/popup/components/InlineSpinner';
import { SelectCheckbox } from '@/entrypoints/popup/components/SelectionBar';
import AccountFingerprintInput from '@/entrypoints/popup/components/Sharing/AccountFingerprintInput';
import StepProgress from '@/entrypoints/popup/components/StepProgress';

/** The account an account fingerprint belongs to. */
export type AccountLookupResult = { username: string };

/**
 * Somebody verified before, who can be invited without their account fingerprint.
 */
export type KnownPerson = {
  userId: string;
  username: string;
};

type InviteMemberWizardProps = {
  isOpen: boolean;
  /** The folder the invitation is for. */
  folderName: string;
  /** Whether the folder holds email aliases, whose emails the person can read too. */
  hasAliases: boolean;
  /** The people verified before who are not in the folder yet, offered before the fingerprint field. */
  people?: KnownPerson[];
  /** Find the account behind an account fingerprint. */
  onLookup: (code: string) => Promise<AccountLookupResult>;
  /** Invite the account behind an account fingerprint, shown under `username`. */
  onInvite: (code: string, username: string) => Promise<void>;
  /** Invite somebody verified before; throws an error with the message to show. */
  onInvitePerson?: (userId: string, username: string) => Promise<void>;
  /** Remove somebody from the people verified before. */
  onRemovePerson?: (userId: string) => Promise<void>;
  onClose: () => void;
};

const STEP_COUNT = 2;

/**
 * Two step wizard that picks somebody verified before or takes a new person's account fingerprint, then confirms who gets invited. It closes
 * once the invitation is sent; the folder's access dialog behind it shows the fingerprint the invitee needs.
 */
const InviteMemberWizard: React.FC<InviteMemberWizardProps> = ({ isOpen, folderName, hasAliases, people = [], onLookup, onInvite, onInvitePerson, onRemovePerson, onClose }) => {
  const { t } = useTranslation();
  const [step, setStep] = useState(1);
  const [code, setCode] = useState('');
  const [account, setAccount] = useState<AccountLookupResult | null>(null);
  const [selected, setSelected] = useState<KnownPerson | null>(null);
  const [isNewPerson, setIsNewPerson] = useState(false);
  const [personToRemove, setPersonToRemove] = useState<KnownPerson | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Whether the user ticked that the person gets full access. */
  const [isAccepted, setIsAccepted] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setStep(1);
      setCode('');
      setAccount(null);
      setSelected(null);
      setIsNewPerson(false);
      setPersonToRemove(null);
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
   * @param action - the action.
   */
  const runStep = async (action: () => Promise<void>): Promise<void> => {
    setIsBusy(true);
    setError(null);
    try {
      await action();
    } catch (stepError) {
      setError(stepError instanceof Error && stepError.message.length > 0 ? stepError.message : t('common.errors.unknownErrorTryAgain'));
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
   * Remove a person from the people known.
   * @param knownPerson - the person to remove.
   */
  const removePerson = (knownPerson: KnownPerson): Promise<void> => {
    setPersonToRemove(null);
    return runStep(async () => {
      await onRemovePerson?.(knownPerson.userId);
      setSelected(previous => (previous?.userId === knownPerson.userId ? null : previous));
    });
  };

  /**
   * Close, unless a step is running or a removal is being confirmed on top.
   */
  const close = (): void => {
    if (!isBusy && !personToRemove) {
      onClose();
    }
  };

  const footer = (
    <ModalActions>
      {step === 1 && <ModalButton variant="secondary" onClick={close} disabled={isBusy}>{t('common.cancel')}</ModalButton>}
      {step === 1 && <ModalButton id="invite-wizard-next" type="submit" form="invite-member-form" disabled={isBusy || !canContinue}>{t('common.next')}</ModalButton>}
      {step === 2 && <ModalButton variant="secondary" onClick={() => setStep(1)} disabled={isBusy}>{t('common.back')}</ModalButton>}
      {step === 2 && <ModalButton id="invite-wizard-confirm" onClick={() => void invite()} disabled={isBusy || !isAccepted}>{t('common.invite')}</ModalButton>}
    </ModalActions>
  );

  return (
    <ModalWrapper isOpen={isOpen} onClose={close} title={t('sharing.invitePeople')} showCloseButton={!isBusy} footer={footer}>
      <StepProgress step={step} total={STEP_COUNT} label={t('common.stepProgress', { current: step, total: STEP_COUNT })} />

      {/* While a step works (looking the fingerprint up, or sharing the folder and sending the invitation) its content makes way for a spinner. */}
      {isBusy && <InlineSpinner text={t('common.loading')} />}

      {step === 1 && !isBusy && (
        <form
          id="invite-member-form"
          className="space-y-4"
          onSubmit={event => {
            event.preventDefault();
            if (!isBusy && canContinue) {
              void lookup();
            }
          }}
        >
          {/* Somebody verified before needs no fingerprint, so they come first; someone new (and anybody on a new account) gets the fingerprint field. */}
          {showsKnown && (
            <div className="space-y-2">
              <ul className="space-y-2">
                {people.map(knownPerson => {
                  const isSelected = selected?.userId === knownPerson.userId;
                  return (
                    <li key={knownPerson.userId} className="relative">
                      <button
                        type="button"
                        data-person-option={knownPerson.username}
                        onClick={() => setSelected(isSelected ? null : knownPerson)}
                        className={`flex w-full items-center gap-1 rounded-lg border py-2 pl-3 pr-10 text-left text-sm transition-colors ${isSelected ? 'border-primary-500 bg-primary-50 text-gray-900 dark:bg-primary-500/10 dark:text-white' : 'border-gray-200 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-700/50'}`}
                      >
                        <SelectCheckbox isSelected={isSelected} />
                        <span className="truncate">{knownPerson.username}</span>
                      </button>
                      {onRemovePerson && (
                        <button
                          type="button"
                          data-remove-person={knownPerson.username}
                          title={t('sharing.removePerson')}
                          aria-label={`${t('sharing.removePerson')}: ${knownPerson.username}`}
                          onClick={() => setPersonToRemove(knownPerson)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-gray-400 hover:text-red-600 hover:bg-gray-100 dark:hover:text-red-400 dark:hover:bg-gray-700"
                        >
                          <Icon name="x" className="w-4 h-4" />
                        </button>
                      )}
                    </li>
                  );
                })}
                {/* The last option opens the fingerprint field instead of being picked, so it looks like a way on rather than a person. */}
                <li>
                  <button id="invite-wizard-new-person" type="button" onClick={() => setIsNewPerson(true)} className="flex w-full items-center gap-1 rounded-lg border border-dashed border-gray-300 px-3 py-2 text-left text-sm font-medium text-primary-600 transition-colors hover:border-primary-500 hover:bg-primary-50 dark:border-gray-600 dark:text-primary-400 dark:hover:bg-primary-500/10">
                    <Icon name="plus" className="w-4 h-4 mr-2 shrink-0" />
                    <span className="truncate">{t('common.add')}</span>
                    <Icon name="chevron-right" className="ml-auto w-4 h-4 shrink-0 text-gray-400" />
                  </button>
                </li>
              </ul>
            </div>
          )}

          {!showsKnown && (
            <div className="space-y-3">
              {people.length > 0 && (
                <button type="button" onClick={() => setIsNewPerson(false)} className="inline-flex items-center gap-1 -ml-1.5 pl-0.5 pr-2 py-1 rounded-md text-sm font-medium text-gray-500 hover:text-gray-900 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-white dark:hover:bg-gray-700 transition-colors">
                  <Icon name="chevron-left" className="w-4 h-4" />
                  {t('common.back')}
                </button>
              )}
              <p className="text-sm text-gray-500 dark:text-gray-400">{t('sharing.inviteWizardFingerprintHint')}</p>
              <AccountFingerprintInput id="invite-wizard-fingerprint" value={code} onChange={setCode} autoFocus />
            </div>
          )}
        </form>
      )}

      {step === 2 && account && !isBusy && (
        <div className="space-y-4">
          <p className="text-sm text-gray-600 dark:text-gray-300">{t('sharing.inviteWizardConfirm')}</p>
          {/* The username is what the user checks here, so it stands out and is never cut off. */}
          <p id="invite-wizard-username" className="rounded-lg border border-gray-300 bg-gray-50 px-4 py-4 text-center text-xl font-semibold text-gray-900 break-all dark:border-gray-600 dark:bg-gray-700/50 dark:text-white">{account.username}</p>
          <ConfirmCheckbox isChecked={isAccepted} label={withAliasNotice(t('sharing.inviteWizardAccept', { folder: folderName }), 'sharing.fullAccessAliases', hasAliases, t)} onChange={setIsAccepted} />
        </div>
      )}

      {error && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}

      <ConfirmDeleteModal
        isOpen={personToRemove !== null}
        onClose={() => setPersonToRemove(null)}
        onConfirm={() => personToRemove && void removePerson(personToRemove)}
        title={t('sharing.removePerson')}
        message={t('sharing.removePersonConfirm', { username: personToRemove?.username ?? '' })}
        confirmText={t('common.remove')}
      />
    </ModalWrapper>
  );
};

export default InviteMemberWizard;
