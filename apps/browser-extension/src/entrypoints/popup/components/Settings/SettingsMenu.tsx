import React from 'react';

import CountBadge from '@/entrypoints/popup/components/CountBadge';
import Icon from '@/entrypoints/popup/components/Icons/Icon';

import type { UiIconName } from '@aliasvault/models/icons';

/**
 * The small uppercase title above a settings section.
 */
export const SettingsSectionTitle: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <h2 className="px-1 mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{children}</h2>
);

type SettingsTextFieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string;
  hint?: string;
  children?: React.ReactNode;
};

/**
 * A titled text input with an optional error and hint below it; children render after the hint.
 */
export const SettingsTextField: React.FC<SettingsTextFieldProps> = ({ id, label, value, onChange, placeholder, error, hint, children }) => (
  <section>
    <label htmlFor={id} className="block px-1 mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{label}</label>
    <input
      id={id}
      type="text"
      value={value}
      onChange={e => onChange(e.target.value)}
      placeholder={placeholder}
      aria-invalid={Boolean(error)}
      className={`w-full px-4 py-3 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white rounded-lg shadow-sm border ${error ? 'border-red-500' : 'border-gray-200 dark:border-gray-700'} focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent`}
    />
    {error && <p className="px-1 mt-1.5 text-sm text-red-500">{error}</p>}
    {hint && <p className="px-1 mt-1.5 text-sm text-gray-500 dark:text-gray-400">{hint}</p>}
    {children}
  </section>
);

type SettingsGroupProps = {
  title?: string;
  children: React.ReactNode;
};

/**
 * A section of a settings page: a card of rows, with its title above the card.
 */
export const SettingsGroup: React.FC<SettingsGroupProps> = ({ title, children }) => (
  <section>
    {title && <SettingsSectionTitle>{title}</SettingsSectionTitle>}
    <div className="bg-white dark:bg-gray-800 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden">
      <div className="divide-y divide-gray-200 dark:divide-gray-700">
        {children}
      </div>
    </div>
  </section>
);

type SettingsFieldProps = {
  id?: string;
  label?: string;
  labelSuffix?: React.ReactNode;
  description?: string;
  children?: React.ReactNode;
};

const FIELD_LABEL_CLASSES = 'block text-gray-900 dark:text-white';

/**
 * A row in a settings group with an optional label and description above its control or content.
 */
export const SettingsField: React.FC<SettingsFieldProps> = ({ id, label, labelSuffix, description, children }) => (
  <div className="px-4 py-3">
    {label && (
      <div className="flex items-center gap-2">
        {id ? <label htmlFor={id} className={FIELD_LABEL_CLASSES}>{label}</label> : <p className={FIELD_LABEL_CLASSES}>{label}</p>}
        {labelSuffix}
      </div>
    )}
    {description && <p className={`text-sm text-gray-600 dark:text-gray-400 ${label ? 'mt-0.5' : ''}`}>{description}</p>}
    {children && <div className={label || description ? 'mt-3' : ''}>{children}</div>}
  </div>
);

type SettingsRowProps = {
  id?: string;
  label: string;
  icon: UiIconName;
  onClick: () => void;
  badge?: string;
  count?: number;
  external?: boolean;
  danger?: boolean;
  disabled?: boolean;
  disabledReason?: string;
};

/**
 * One navigation row in a settings group.
 */
export const SettingsRow: React.FC<SettingsRowProps> = ({ id, label, icon, onClick, badge, count, external, danger, disabled, disabledReason }) => (
  <button
    id={id}
    onClick={onClick}
    disabled={disabled}
    title={disabled ? disabledReason : undefined}
    className="w-full px-4 py-3 flex items-center justify-between hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
  >
    <div className="flex items-center">
      <Icon name={icon} className={`w-5 h-5 mr-3 ${danger ? 'text-red-600 dark:text-red-400' : 'text-gray-600 dark:text-gray-400'}`} />
      <span className={`text-left ${danger ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-white'}`}>{label}</span>
      {badge && (
        <span className="ml-2 px-1.5 py-0.5 text-[10px] font-semibold rounded-full bg-primary-500/20 dark:bg-primary-900/50 text-primary-900 dark:text-primary-300 uppercase tracking-wide">
          {badge}
        </span>
      )}
    </div>
    <div className="flex items-center gap-2">
      {count !== undefined && count > 0 && <CountBadge count={count} />}
      <Icon name={external ? 'external-link' : 'chevron-right'} className="w-4 h-4 text-gray-400" />
    </div>
  </button>
);

/**
 * The track and knob of an on/off switch, without any behaviour; the track darkens while its enabled button is hovered.
 */
const SwitchTrack: React.FC<{ checked: boolean; disabled?: boolean }> = ({ checked, disabled }) => {
  const hover = disabled ? '' : checked ? 'group-hover:bg-primary-600' : 'group-hover:bg-gray-400 dark:group-hover:bg-gray-500';
  return (
    <span className={`flex shrink-0 w-11 h-6 p-0.5 rounded-full transition-colors ${checked ? 'justify-end bg-primary-500' : 'justify-start bg-gray-300 dark:bg-gray-600'} ${hover}`}>
      <span className="w-5 h-5 rounded-full bg-white shadow" />
    </span>
  );
};

type ToggleSwitchProps = {
  id?: string;
  label: string;
  checked: boolean;
  onChange?: () => void;
  disabled?: boolean;
};

/**
 * On/off switch.
 */
export const ToggleSwitch: React.FC<ToggleSwitchProps> = ({ id, label, checked, onChange, disabled }) => (
  <button
    id={id}
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={onChange}
    disabled={disabled}
    className="group shrink-0 rounded-full disabled:opacity-50 disabled:cursor-not-allowed"
  >
    <SwitchTrack checked={checked} disabled={disabled} />
  </button>
);

type SettingsToggleRowProps = {
  id?: string;
  label: string;
  labelSuffix?: React.ReactNode;
  description?: string;
  icon?: UiIconName;
  checked: boolean;
  onChange?: () => void;
  disabled?: boolean;
};

/**
 * A settings row with a label and an on/off switch.
 */
export const SettingsToggleRow: React.FC<SettingsToggleRowProps> = ({ id, label, labelSuffix, description, icon, checked, onChange, disabled }) => (
  <div className="px-4 py-3 flex items-center justify-between gap-4">
    <div className="flex items-center min-w-0">
      {icon && <Icon name={icon} className="w-5 h-5 mr-3 shrink-0 text-gray-600 dark:text-gray-400" />}
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <p className="text-gray-900 dark:text-white">{label}</p>
          {labelSuffix}
        </div>
        {description && <p className="mt-0.5 text-sm text-gray-600 dark:text-gray-400">{description}</p>}
      </div>
    </div>
    <ToggleSwitch id={id} label={label} checked={checked} onChange={onChange} disabled={disabled} />
  </div>
);
