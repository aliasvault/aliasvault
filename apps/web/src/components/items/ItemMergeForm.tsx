import { scopedKey, type ItemRef } from '@aliasvault/client/database/ItemRef';
import { isCheckboxChecked } from '@aliasvault/client/items/fieldRules/CheckboxRules';
import { MergeConflictKeys, planMerge, suggestTarget, type MergeChoice, type MergeChoices, type MergeConflict, type MergeSide } from '@aliasvault/client/items/ItemMerge';
import { getItemSubtitle, itemTypeTitleKey } from '@aliasvault/client/items/ItemTypeRegistry';
import { FieldTypes, type ItemType, getFieldLabelKey, getSystemField } from '@aliasvault/models/vault';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import WarningBox from '@/components/alerts/WarningBox';
import ItemIcon from '@/components/items/ItemIcon';
import ItemUrlLine from '@/components/items/ItemUrlLine';
import Button from '@/components/shared/Button';
import Icon from '@/components/shared/Icon';
import RadioInput from '@/components/shared/RadioInput';
import { useDb } from '@/context/DbContext';
import { useDateDisplay } from '@/context/DisplayFormatContext';
import { useNotifications } from '@/context/NotificationContext';
import { useVaultMutate, VaultPushFailedError } from '@/hooks/useVaultMutate';

type ItemMergeFormProps = {
  items: [ItemRef, ItemRef];
  onClose: () => void;
  onMerged: (item: ItemRef) => void;
};

/**
 * The key of an item side.
 */
function keyOf(side: MergeSide): string {
  return scopedKey(side.item.ManifestId, side.item.Id);
}

/**
 * Merge two items: pick the item to keep, then the value to keep for every field both fill differently.
 */
const ItemMergeForm: React.FC<ItemMergeFormProps> = ({ items, onClose, onMerged }) => {
  const { t } = useTranslation();
  const dates = useDateDisplay();
  const dbContext = useDb();
  const notifications = useNotifications();
  const { executeVaultMutationAsync } = useVaultMutate();
  const [isMerging, setIsMerging] = useState(false);
  const [revealed, setRevealed] = useState<string[]>([]);

  const sides = useMemo(() => items.map(ref => dbContext.sqliteClient?.items.getMergeSide(ref) ?? null), [dbContext.sqliteClient, items]);
  const [first, second] = sides;
  const [targetKey, setTargetKey] = useState<string | null>(() => (first && second ? keyOf(suggestTarget(first, second)) : null));
  const [picks, setPicks] = useState<Record<string, string>>({});

  if (!first || !second || !targetKey) {
    return null;
  }

  const target = keyOf(first) === targetKey ? first : second;
  const source = target === first ? second : first;
  const plan = planMerge(target, source);

  /**
   * The choice of a conflict relative to the item being kept.
   */
  const choiceOf = (conflict: MergeConflict): MergeChoice => (picks[conflict.key] ?? targetKey) === targetKey ? 'target' : 'source';
  const choices: MergeChoices = Object.fromEntries(plan.conflicts.map(conflict => [conflict.key, choiceOf(conflict)]));

  /**
   * The label of a conflict row.
   */
  const conflictLabel = (conflict: MergeConflict): string => {
    if (conflict.key === MergeConflictKeys.Name) {
      return t('items.itemName');
    }
    if (conflict.key === MergeConflictKeys.Passkeys) {
      return t('common.passkeys');
    }
    return t(getFieldLabelKey(conflict.key), { defaultValue: conflict.key });
  };

  /**
   * A conflicting field value as the item page shows it.
   */
  const shownValue = (key: string, value: string): string => {
    const fieldType = getSystemField(key)?.FieldType;
    if (fieldType === FieldTypes.Checkbox) {
      return isCheckboxChecked(value) ? t('common.yes') : t('common.no');
    }
    return fieldType === FieldTypes.Date ? dates.calendarDate(value) : value;
  };

  /**
   * The translated name of an item type.
   */
  const typeName = (type: ItemType): string => {
    const titleKey = itemTypeTitleKey(type);
    return titleKey ? t(titleKey) : type;
  };

  /**
   * A stored date-time as a relative time, e.g. "3 days ago".
   */

  /**
   * Save the merge.
   */
  const merge = async (): Promise<void> => {
    if (isMerging || plan.blocker) {
      return;
    }
    setIsMerging(true);
    const targetRef = { Id: target.item.Id, ManifestId: target.item.ManifestId };
    try {
      await executeVaultMutationAsync(async () => {
        await dbContext.sqliteClient!.items.merge(targetRef, { Id: source.item.Id, ManifestId: source.item.ManifestId }, choices);
      });
      notifications.addSuccessMessage(t('items.toasts.itemsMerged'));
      onMerged(targetRef);
    } catch (error) {
      // Failed push (e.g. server not reachable).
      if (!(error instanceof VaultPushFailedError)) {
        console.error('Error merging items:', error);
        notifications.addErrorMessage(t('common.errorGeneric'), true);
      }
      setIsMerging(false);
    }
  };

  /**
   * One of the two values a conflict row offers, as a toggle button.
   */
  const renderOption = (conflict: MergeConflict, pick: string, label: string, value: string): React.ReactNode => {
    const choice = pick === targetKey ? 'target' : 'source';
    const isChosen = choiceOf(conflict) === choice;
    const masked = conflict.isHidden && !revealed.includes(conflict.key);
    return (
      <button
        key={pick}
        id={`merge-choice-${conflict.key}-${choice}`}
        type="button"
        onClick={() => setPicks({ ...picks, [conflict.key]: pick })}
        aria-pressed={isChosen}
        className={`flex-1 min-w-0 text-left px-3 py-2 rounded-lg border text-sm ${isChosen ? 'border-primary-500 bg-primary-500/15 dark:bg-primary-500/10 text-gray-900 dark:text-white' : 'border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'}`}
      >
        {label && <span className="block text-xs text-gray-500 dark:text-gray-400 truncate">{label}</span>}
        <span className="block truncate">{masked ? '••••••••' : shownValue(conflict.key, value)}</span>
      </button>
    );
  };

  const actions = (
    <>
      {!plan.blocker && (
        <Button id="merge-confirm" onClick={() => void merge()} isDisabled={isMerging} additionalClasses="w-full sm:w-auto">
          {t('items.merge.action')}
        </Button>
      )}
      <Button color="outline" onClick={onClose} isDisabled={isMerging} additionalClasses="mt-3 w-full sm:mt-0 sm:w-auto">
        {t('common.cancel')}
      </Button>
    </>
  );

  const body = plan.blocker ? (
    <WarningBox icon="exclamation">
      {plan.blocker === 'type' ? t('items.merge.differentTypes', { types: [first, second].map(side => typeName(side.item.ItemType)).join(', ') }) : t('items.merge.differentFolders')}
    </WarningBox>
  ) : (
    <div className="space-y-5 text-sm">
      <fieldset className="min-w-0">
        <legend className="mb-2 font-medium text-gray-900 dark:text-white">{t('items.merge.keep')}</legend>
        <div className="space-y-2">
          {[first, second].map(side => {
            const isKept = keyOf(side) === targetKey;
            return (
              <label key={keyOf(side)} className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer ${isKept ? 'border-primary-500 bg-primary-500/15 dark:bg-primary-500/10' : 'border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700'}`}>
                <RadioInput name="merge-keep" isSelected={isKept} onSelect={() => setTargetKey(keyOf(side))} />
                <ItemIcon item={side.item} sizeClass="w-8 h-8" />
                <span className="min-w-0">
                  <span className="block truncate font-medium text-gray-900 dark:text-white">{side.item.Name || t('items.untitled')}</span>
                  <span className="block truncate text-xs text-gray-500 dark:text-gray-400">{getItemSubtitle(side.item)}</span>
                  <ItemUrlLine item={side.item} className="text-xs" />
                  <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
                    {t('common.lastChanged', { time: dates.relative(side.lastChangedAt) })} · {t('common.lastUsed', { time: side.lastUsedAt ? dates.relative(side.lastUsedAt) : t('common.never') })}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {plan.conflicts.length > 0 && (
        <div>
          <p className="mb-2 text-gray-700 dark:text-gray-300">{t('items.merge.chooseValues')}</p>
          <div className="space-y-3">
            {plan.conflicts.map(conflict => (
              <div key={conflict.key}>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-medium text-gray-700 dark:text-gray-300">{conflictLabel(conflict)}</span>
                  {conflict.isHidden && (
                    <button
                      type="button"
                      onClick={() => setRevealed(revealed.includes(conflict.key) ? revealed.filter(key => key !== conflict.key) : [...revealed, conflict.key])}
                      title={revealed.includes(conflict.key) ? t('common.hidePassword') : t('common.showPassword')}
                      aria-label={revealed.includes(conflict.key) ? t('common.hidePassword') : t('common.showPassword')}
                      className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
                    >
                      <Icon name={revealed.includes(conflict.key) ? 'eye-off' : 'eye'} className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <div className="flex gap-2">
                  {[first, second].map(side => renderOption(conflict, keyOf(side), conflict.key === MergeConflictKeys.Name ? '' : side.item.Name || t('items.untitled'), side === target ? conflict.target : conflict.source))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <p className="text-gray-500 dark:text-gray-400">{t('items.merge.combined')}</p>
    </div>
  );

  return (
    <div className="space-y-5">
      {body}
      <div className="sm:flex sm:flex-row-reverse sm:justify-start gap-2">{actions}</div>
    </div>
  );
};

export default ItemMergeForm;
