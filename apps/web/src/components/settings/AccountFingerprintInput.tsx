import { accountFingerprintGroups, activeAccountFingerprintGroup, enterAccountFingerprint } from '@aliasvault/client/sharing/SharingView';
import React from 'react';
import { useTranslation } from 'react-i18next';

type AccountFingerprintInputProps = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
};

const BOX_CLASS = 'flex h-11 items-center justify-center rounded-lg border border-gray-300 bg-gray-50 tabular-nums text-base font-semibold tracking-wider text-gray-900 dark:border-gray-600 dark:bg-gray-700 dark:text-white';

/** The box the next digit goes into, marked while the input has the focus. */
const ACTIVE_BOX_CLASS = 'group-focus-within:border-primary-500 group-focus-within:ring-1 group-focus-within:ring-primary-500 dark:group-focus-within:border-primary-500';

/** The text cursor drawn after the digits in the active box, as the real input is invisible. */
const CARET_CLASS = 'ml-0.5 hidden h-5 w-0.5 animate-blink bg-gray-900 group-focus-within:block dark:bg-white';

/**
 * Keep the caret at the end, so a click on any box types after the digits entered so far.
 * @param event - the selection change.
 */
const keepCaretAtEnd = (event: React.SyntheticEvent<HTMLInputElement>): void => {
  const input = event.currentTarget;
  const end = input.value.length;
  if (input.selectionStart !== end || input.selectionEnd !== end) {
    input.setSelectionRange(end, end);
  }
};

/**
 * An account fingerprint input shown as five boxes of four digits. One invisible input over the boxes takes the typing,
 * so backspace and paste work as in any text field.
 */
const AccountFingerprintInput: React.FC<AccountFingerprintInputProps> = ({ id, value, onChange, autoFocus = false }) => {
  const { t } = useTranslation();
  const groups = accountFingerprintGroups(value);
  const activeGroup = activeAccountFingerprintGroup(groups);

  return (
    <div className="group relative">
      <input
        id={id}
        type="text"
        value={value}
        onChange={event => onChange(enterAccountFingerprint(value, event.target.value))}
        onSelect={keepCaretAtEnd}
        aria-label={t('sharing.yourFingerprint')}
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        autoFocus={autoFocus}
        className="absolute inset-0 h-full w-full cursor-text text-base opacity-0"
      />
      <div aria-hidden="true" className="pointer-events-none grid grid-cols-5 gap-2">
        {groups.map((group, index) => (
          <div key={index} className={`${BOX_CLASS} ${index === activeGroup ? ACTIVE_BOX_CLASS : ''}`}>
            {group}
            {/* Keyed on the value, so the cursor restarts its blink on every keystroke. */}
            {index === activeGroup && <span key={value} className={CARET_CLASS} />}
          </div>
        ))}
      </div>
    </div>
  );
};

export default AccountFingerprintInput;
