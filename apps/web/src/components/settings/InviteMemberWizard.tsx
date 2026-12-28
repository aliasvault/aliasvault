import { sharingText, splitAround } from '@aliasvault/client/sharing/SharingView';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import AlertMessageError from '@/components/alerts/AlertMessageError';
import RingLoadingIndicator from '@/components/loading/RingLoadingIndicator';
import AccountFingerprintInput from '@/components/settings/AccountFingerprintInput';
import ConfirmCheckbox from '@/components/shared/ConfirmCheckbox';
import FormModal from '@/components/shared/FormModal';
import Icon from '@/components/shared/Icon';
import { ModalButton } from '@/components/shared/ModalActions';
import { CheckboxBox } from '@/components/shared/SelectCheckbox';
import StepProgress from '@/components/shared/StepProgress';
import { useConfirmModal } from '@/context/ConfirmModalContext';

/**
 * `text` with `value` in bold.
 * @param text - the full text.
 * @param value - the part to emphasize.
 */
const emphasized = (text: string, value: string): React.ReactNode => {
  const [before, bold, after] = splitAround(text, value);
  return <>{before}<strong className="font-semibold text-gray-900 dark:text-white">{bold}</strong>{after}</>;
};

/**
 * The account an account fingerprint belongs to.
 */
export type AccountLookupResult = {
  username: string;
};

/**
 * Somebody verified before, who can be invited without their account fingerprint.
 */
export type KnownPerson = {
  userId: string;
  username: string;
};

type InviteMemberWizardProps = {
  isOpen: boolean;
  /** Find the account behind an account fingerprint; throws an error with the message to show. */
  onLookup: (code: string) => Promise<AccountLookupResult>;
  /** Invite the account behind an account fingerprint, shown under `username`; throws an error with the message to show. */
  onInvite: (code: string, username: string) => Promise<void>;
  /** The people verified before who are not in the folder yet, offered before the fingerprint field. */
  people?: KnownPerson[];
  /** Invite somebody verified before; throws an error with the message to show. */
  onInvitePerson?: (userId: string, username: string) => Promise<void>;
  /** Remove somebody from the people verified before; throws an error with the message to show. */
  onRemovePerson?: (userId: string) => Promise<void>;
  /** The folder the invitation is for. */
  folderName: string;
  /** Whether inviting turns a personal folder into a shared one. */
  sharesFolder?: boolean;
  onClose: () => void;
};

const STEP_COUNT = 2;

/**
 * Two step wizard that picks somebody verified before or takes a new person's account fingerprint, then confirms who gets invited. It closes
 * once the invitation is sent; the folder's access dialog behind it shows the fingerprint the invitee needs.
 */
const InviteMemberWizard: React.FC<InviteMemberWizardProps> = ({ isOpen, onLookup, onInvite, people = [], onInvitePerson, onRemovePerson, folderName, sharesFolder = false, onClose }) => {
  const { t } = useTranslation();
  const { showConfirmation } = useConfirmModal();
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
  const canContinue = showsKnown ? selected !== null : trimmedCode.length > 0;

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
   * The primary action of the current step, also run on Enter.
   */
  const confirm = (): void => {
    if (isBusy) {
      return;
    }
    if (step === 1 && canContinue) {
      void lookup();
    } else if (step === 2 && isAccepted) {
      void invite();
    }
  };

  /**
   * Remove a person from the people known, once confirmed.
   * @param knownPerson - the person to remove.
   */
  const removePerson = async (knownPerson: KnownPerson): Promise<void> => {
    if (!await showConfirmation(sharingText.removePerson, sharingText.removePersonConfirm(knownPerson.username), t('common.remove'), t('common.cancel'), 'danger')) {
      return;
    }
    await runStep(async () => {
      await onRemovePerson?.(knownPerson.userId);
      setSelected(previous => (previous?.userId === knownPerson.userId ? null : previous));
    });
  };

  /**
   * Close, unless a step is running.
   */
  const close = (): void => {
    if (!isBusy) {
      onClose();
    }
  };

  const footer = (
    <>
      {step === 1 && <ModalButton variant="secondary" disabled={isBusy} onClick={close}>{t('common.cancel')}</ModalButton>}
      {step === 1 && <ModalButton id="invite-wizard-next" disabled={isBusy || !canContinue} onClick={confirm}>{t('common.next')}</ModalButton>}
      {step === 2 && <ModalButton variant="secondary" disabled={isBusy} onClick={() => setStep(1)}>{t('common.back')}</ModalButton>}
      {step === 2 && <ModalButton id="invite-wizard-confirm" disabled={isBusy || !isAccepted} onClick={confirm}>{sharingText.invite}</ModalButton>}
    </>
  );

  return (
    <FormModal isOpen={isOpen} title={sharingText.invitePeople} maxWidth="xl" closeOnOverlayClick={false} closeOnEscape={!isBusy} footerContent={footer} onClose={close} onConfirm={confirm}>
      <StepProgress step={step} total={STEP_COUNT} label={sharingText.wizardStep(step, STEP_COUNT)} className="mb-5" />

      {/* While a step works (looking the fingerprint up, or sharing the folder and sending the invitation) its content makes way for a spinner. */}
      {isBusy && <RingLoadingIndicator label={step === 2 && sharesFolder ? sharingText.wizardCreating : t('common.loading')} className="py-10" />}

      {step === 1 && !isBusy && (
        <div className="space-y-4">
          {/* Somebody verified before needs no fingerprint, so they come first; someone new (and anybody on a new account) gets the fingerprint field. */}
          {showsKnown && (
            <div className="space-y-3">
              <h4 className="text-base font-medium text-gray-900 dark:text-white">{sharingText.inviteWizardChooseTitle}</h4>
              <ul className="space-y-2">
                {people.map(knownPerson => {
                  const isSelected = selected?.userId === knownPerson.userId;
                  return (
                    <li key={knownPerson.userId} className="relative">
                      <button
                        type="button"
                        data-person-option={knownPerson.username}
                        onClick={() => setSelected(isSelected ? null : knownPerson)}
                        className={`flex w-full items-center gap-3 rounded-lg border py-2.5 pl-4 pr-12 text-left text-sm transition-colors ${isSelected ? 'border-primary-500 bg-primary-50 text-gray-900 dark:bg-primary-500/10 dark:text-white' : 'border-gray-200 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-700/50'}`}
                      >
                        <CheckboxBox isSelected={isSelected} />
                        <span className="truncate">{knownPerson.username}</span>
                      </button>
                      {onRemovePerson && (
                        <button
                          type="button"
                          data-remove-person={knownPerson.username}
                          title={sharingText.removePerson}
                          aria-label={`${sharingText.removePerson}: ${knownPerson.username}`}
                          onClick={() => void removePerson(knownPerson)}
                          onKeyDown={event => {
                            // Enter presses this button only, not the wizard's Next.
                            if (event.key === 'Enter') {
                              event.stopPropagation();
                            }
                          }}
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
                  <button id="invite-wizard-new-person" type="button" onClick={() => setIsNewPerson(true)} className="flex w-full items-center gap-3 rounded-lg border border-dashed border-gray-300 px-4 py-2.5 text-left text-sm font-medium text-primary-600 transition-colors hover:border-primary-500 hover:bg-primary-50 dark:border-gray-600 dark:text-primary-400 dark:hover:bg-primary-500/10">
                    <Icon name="plus" className="w-[18px] h-[18px] shrink-0" />
                    <span className="truncate">{sharingText.inviteWizardNewPerson}</span>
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
              <h4 className="text-base font-medium text-gray-900 dark:text-white">{sharingText.inviteWizardFingerprintTitle}</h4>
              <p className="text-sm text-gray-500 dark:text-gray-400">{sharingText.inviteWizardFingerprintHint}</p>
              <AccountFingerprintInput id="invite-wizard-fingerprint" value={code} onChange={setCode} autoFocus />
            </div>
          )}
        </div>
      )}

      {step === 2 && account && !isBusy && (
        <div className="space-y-3">
          <h4 className="text-base font-medium text-gray-900 dark:text-white">{sharingText.inviteWizardConfirmTitle}</h4>
          <p className="text-sm text-gray-600 dark:text-gray-300">{emphasized(sharesFolder ? sharingText.inviteWizardConfirmShare(account.username, folderName) : sharingText.inviteWizardConfirmFolder(account.username, folderName), account.username)}</p>
          <ConfirmCheckbox isChecked={isAccepted} label={sharingText.acceptFullAccess} onChange={setIsAccepted} />
        </div>
      )}

      {error && <AlertMessageError message={error} />}
    </FormModal>
  );
};

export default InviteMemberWizard;
