import { insertSectionCopy, moveCustomField, nextSectionName, sectionBlockRange, snapToFieldSlot, snapToSectionBoundary, stepCustomField } from '@aliasvault/client/items/CustomFieldSections';
import { checkboxValue, isCheckboxChecked } from '@aliasvault/client/items/fieldRules/CheckboxRules';
import { fieldErrorMessage, type FieldErrors } from '@aliasvault/client/items/fieldRules/FieldValidation';
import { FieldTypes, groupBySection } from '@aliasvault/models/vault';
import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import CustomFieldLabel from '@/components/forms/CustomFieldLabel';
import CustomFieldModal from '@/components/forms/CustomFieldModal';
import EditDateFormRow from '@/components/forms/EditDateFormRow';
import EditPasswordFormRow from '@/components/forms/EditPasswordFormRow';
import FormInput from '@/components/forms/FormInput';
import AddFieldButton from '@/components/items/AddFieldButton';
import Card from '@/components/shared/Card';
import ContextMenu, { MenuItem } from '@/components/shared/ContextMenu';
import FormModal from '@/components/shared/FormModal';
import Icon from '@/components/shared/Icon';
import SectionTitle from '@/components/shared/SectionTitle';
import { type FieldEdit, isSectionEdit } from '@/models/ItemEdit';

type DraggableCustomFieldsListProps = {
  customFields: FieldEdit[];
  fieldErrors: FieldErrors;
  onReorder: (reordered: FieldEdit[]) => void;
  onValueChange: (fieldKey: string, value: string) => void;
  onFieldUpdate: (fieldKey: string, label: string, fieldType: string) => void;
  onDelete: (fieldKey: string) => void;
  onAddToSection: (sectionKey: string, label: string, fieldType: string) => void;
  /** The section the rename dialog is open for; the item form opens it right after adding a further section. */
  renaming: string | null;
  onRenamingChange: (sectionKey: string | null) => void;
};

type CustomFieldMenuProps = {
  onEdit: () => void;
  onDuplicate?: () => void;
  onDelete: () => void;
  onMoveUp: (() => void) | null;
  onMoveDown: (() => void) | null;
  compact?: boolean;
};

/**
 * The "more" menu of a field or section.
 */
const CustomFieldMenu: React.FC<CustomFieldMenuProps> = ({ onEdit, onDuplicate, onDelete, onMoveUp, onMoveDown, compact }) => {
  const { t } = useTranslation();
  return (
    <ContextMenu widthClass="w-max min-w-40" renderTrigger={(triggerProps) => (
      <button ref={triggerProps.ref} type="button" onClick={triggerProps.onClick} aria-haspopup="menu" aria-expanded={triggerProps.isOpen} title={t('common.moreOptions')} className={`inline-flex items-center justify-center w-7 h-7 rounded-md text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-700 ${triggerProps.isOpen ? 'bg-gray-100 dark:bg-gray-700' : ''} ${compact ? '-my-1' : ''}`}>
        <Icon name="dots-horizontal" className="w-5 h-5" />
      </button>
    )}>
      <MenuItem icon="pencil-alt" onClick={onEdit}>{t('common.edit')}</MenuItem>
      {onDuplicate && <MenuItem icon="document-duplicate" onClick={onDuplicate}>{t('common.duplicate')}</MenuItem>}
      <MenuItem icon="arrow-narrow-up" disabled={onMoveUp === null} onClick={() => onMoveUp?.()}>{t('common.moveUp')}</MenuItem>
      <MenuItem icon="arrow-narrow-down" disabled={onMoveDown === null} onClick={() => onMoveDown?.()}>{t('common.moveDown')}</MenuItem>
      <MenuItem danger icon="trash" onClick={onDelete}>{t('common.delete')}</MenuItem>
    </ContextMenu>
  );
};

/**
 * What is being dragged: a field, or a section together with its fields.
 */
type DragState = {
  key: string;
  isSection: boolean;
  blockKeys: Set<string>;
  origin: number;
  height: number;
};

/**
 * Collapses the dragged block while keeping it mounted, so the browser keeps the drag going.
 */
const DRAGGED_STYLE: React.CSSProperties = { height: 0, margin: 0, overflow: 'hidden', opacity: 0 };

/**
 * The custom fields editor of an item.
 */
const DraggableCustomFieldsList: React.FC<DraggableCustomFieldsListProps> = ({ customFields, fieldErrors, onReorder, onValueChange, onFieldUpdate, onDelete, onAddToSection, renaming, onRenamingChange }) => {
  const { t } = useTranslation();
  const [editingField, setEditingField] = useState<FieldEdit | null>(null);
  // The section the add field dialog is open for.
  const [addingTo, setAddingTo] = useState<string | null>(null);
  const renamingSection = renaming ? customFields.find(f => f.FieldKey === renaming) : undefined;
  // The section waiting for the user to confirm deleting it with its fields.
  const [deletingSection, setDeletingSection] = useState<{ section: FieldEdit; fields: FieldEdit[] } | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  // The drag as the event handlers see it, set at once: a quick drag can reach dragover before the next render.
  const dragRef = useRef<DragState | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const others = drag ? customFields.filter(f => !drag.blockKeys.has(f.FieldKey)) : customFields;
  const groups = groupBySection(customFields, isSectionEdit);
  const fieldCount = customFields.filter(f => !isSectionEdit(f)).length;

  /**
   * Start dragging with a chip of the label as drag image.
   */
  const handleDragStart = (e: React.DragEvent<HTMLElement>, field: FieldEdit): void => {
    const index = customFields.indexOf(field);
    const [start, end] = sectionBlockRange(customFields, index, isSectionEdit);
    const block = e.currentTarget.closest<HTMLElement>('[data-drag-block]');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', field.FieldKey);
    // The browser takes a picture of the chip right away, so it only has to exist (off screen) during this event.
    const chip = document.createElement('div');
    chip.textContent = field.Label;
    chip.className = `fixed -top-96 left-0 max-w-xs truncate rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-4 py-2 ${isSectionEdit(field) ? 'text-lg font-semibold text-gray-900 dark:text-white' : 'text-sm font-medium text-gray-700 dark:text-gray-300'}`;
    document.body.appendChild(chip);
    e.dataTransfer.setDragImage(chip, 20, chip.offsetHeight / 2);
    setTimeout(() => chip.remove(), 0);
    const state: DragState = { key: field.FieldKey, isSection: isSectionEdit(field), blockKeys: new Set(customFields.slice(start, end).map(f => f.FieldKey)), origin: start, height: block?.offsetHeight ?? 0 };
    dragRef.current = state;
    setTimeout(() => {
      setDrag(state);
      setDropIndex(start);
    }, 0);
  };

  /**
   * Reset the drag state.
   */
  const endDrag = (): void => {
    dragRef.current = null;
    setDrag(null);
    setDropIndex(null);
  };

  /**
   * The insertion index (among the entries that do not move) at a pointer height; a section only lands between
   * sections, a field only below the first section.
   */
  const indexAt = (state: DragState, clientY: number): number => {
    const rows = Array.from(containerRef.current?.querySelectorAll<HTMLElement>('[data-drag-item]') ?? []).filter(el => !state.blockKeys.has(el.dataset.dragItem ?? ''));
    const index = rows.filter(el => {
      const rect = el.getBoundingClientRect();
      return clientY > rect.top + rect.height / 2;
    }).length;
    const rest = customFields.filter(f => !state.blockKeys.has(f.FieldKey));
    return state.isSection ? snapToSectionBoundary(rest, index, isSectionEdit, index >= state.origin) : snapToFieldSlot(rest, index, isSectionEdit);
  };

  /**
   * Delete a section with its fields: at once when it is empty, else after the user confirms.
   */
  const deleteSection = (section: FieldEdit, fields: FieldEdit[]): void => {
    if (fields.length === 0) {
      onDelete(section.FieldKey);
    } else {
      setDeletingSection({ section, fields });
    }
  };

  /**
   * Add a copy of a section and its fields, without their values, right after it, with the rename dialog open on its name.
   */
  const duplicateSection = (section: FieldEdit): void => {
    const copyKey = crypto.randomUUID();
    const name = nextSectionName(section.Label, customFields.filter(isSectionEdit).map(f => f.Label));
    onReorder(insertSectionCopy(customFields, customFields.indexOf(section), field => (field === section
      ? { ...field, FieldKey: copyKey, Label: name, Value: '' }
      : { ...field, FieldKey: crypto.randomUUID(), Value: '', Values: [] }), isSectionEdit));
    onRenamingChange(copyKey);
  };

  /**
   * The menu of the field or section at `index`, with the moves it can make; `onDuplicate` is for a section.
   */
  const renderMenu = (index: number, onEdit: () => void, onRemove: () => void, onDuplicate?: () => void): React.ReactNode => {
    const up = stepCustomField(customFields, index, -1, isSectionEdit);
    const down = stepCustomField(customFields, index, 1, isSectionEdit);
    return <CustomFieldMenu compact={!isSectionEdit(customFields[index])} onEdit={onEdit} onDuplicate={onDuplicate} onDelete={onRemove} onMoveUp={up && ((): void => onReorder(up))} onMoveDown={down && ((): void => onReorder(down))} />;
  };

  /**
   * Accept the drag on every element it enters; the placeholder appears under the pointer, and an element that does not take the drag ends it.
   */
  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>): void => {
    if (dragRef.current !== null) {
      e.preventDefault();
    }
  };

  /**
   * Track the insertion index from the pointer position.
   */
  const handleDragOver = (e: React.DragEvent<HTMLDivElement>): void => {
    const state = dragRef.current;
    if (state === null) {
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDropIndex(indexAt(state, e.clientY));
  };

  /**
   * Hide the placeholder once the pointer leaves the list, so a drop outside visibly does nothing.
   */
  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>): void => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setDropIndex(null);
    }
  };

  /**
   * Move the dragged field or section to the placeholder position.
   */
  const handleDrop = (e: React.DragEvent<HTMLDivElement>): void => {
    e.preventDefault();
    const state = dragRef.current;
    const from = customFields.findIndex(f => f.FieldKey === state?.key);
    if (state !== null && from !== -1) {
      const reordered = moveCustomField(customFields, from, indexAt(state, e.clientY), isSectionEdit);
      if (reordered.some((f, i) => f !== customFields[i])) {
        onReorder(reordered);
      }
    }
    endDrag();
  };

  const placeholder = <div key="drop-placeholder" style={{ height: drag?.height ?? 0 }} className={`rounded-lg border-2 border-dashed border-primary-500/60 bg-primary-500/10 ${drag?.isSection ? 'mb-4' : ''}`} />;
  const fieldDrag = drag !== null && !drag.isSection;
  const sectionDrag = drag !== null && drag.isSection;

  /**
   * A field with its label row (the drag handle) and its input.
   */
  const renderField = (field: FieldEdit): React.ReactNode => {
    const inputId = `custom-${field.FieldKey}`;
    const isCheckbox = field.FieldType === FieldTypes.Checkbox;
    const checked = isCheckboxChecked(field.Value);

    /**
     * Flip a checkbox field.
     */
    const toggleCheckbox = (): void => onValueChange(field.FieldKey, checkboxValue(!checked));
    return (
      <React.Fragment key={field.FieldKey}>
        {fieldDrag && dropIndex === others.indexOf(field) && placeholder}
        <div data-drag-block data-drag-item={field.FieldKey} style={drag?.blockKeys.has(field.FieldKey) && !drag.isSection ? DRAGGED_STYLE : undefined} className="relative bg-white dark:bg-gray-800 rounded-lg">
          <div className="cursor-grab active:cursor-grabbing" draggable onDragStart={e => handleDragStart(e, field)} onDragEnd={endDrag}>
            <CustomFieldLabel htmlFor={inputId} label={field.Label} trailing={renderMenu(customFields.indexOf(field), () => setEditingField(field), () => onDelete(field.FieldKey))} checkbox={isCheckbox ? { checked, onToggle: toggleCheckbox } : undefined} />
          </div>

          {/* A checkbox gets no input below its label: the box sits in the label row itself (see CustomFieldLabel). */}
          {field.FieldType === FieldTypes.TextArea ? (
            <div className="relative">
              <FormInput id={inputId} multiline value={field.Value} onValueChange={next => onValueChange(field.FieldKey, next)} />
            </div>
          ) : field.FieldType === FieldTypes.Password ? (
            <EditPasswordFormRow id={inputId} label="" value={field.Value} onChange={v => onValueChange(field.FieldKey, v)} showPassword={false} showGenerateButtons />
          ) : isCheckbox ? null : field.FieldType === FieldTypes.Date ? (
            <EditDateFormRow id={inputId} label="" value={field.Value} onChange={next => onValueChange(field.FieldKey, next)} error={fieldErrorMessage(fieldErrors, field.FieldKey, field.Value)} />
          ) : field.IsHidden || field.FieldType === FieldTypes.Hidden ? (
            <EditPasswordFormRow id={inputId} label="" value={field.Value} onChange={v => onValueChange(field.FieldKey, v)} showPassword={false} showGenerateButtons={false} />
          ) : (
            <div className="relative">
              <FormInput id={inputId} value={field.Value} onValueChange={next => onValueChange(field.FieldKey, next)} />
            </div>
          )}
        </div>
      </React.Fragment>
    );
  };

  /**
   * The fields of a group, with the placeholder where a dragged field would land (its end slot is where the next group starts).
   */
  const renderFields = (fields: FieldEdit[], endSlot: number): React.ReactNode => (
    <div className="space-y-4">
      {fields.map(renderField)}
      {fieldDrag && dropIndex === endSlot && placeholder}
    </div>
  );

  return (
    <>
      <div ref={containerRef} onDragEnter={handleDragEnter} onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDrop}>
        {groups.map((group, index) => {
          const next = groups[index + 1]?.Section;
          const endSlot = next ? others.indexOf(next) : others.length;
          const section = group.Section;
          if (!section) {
            // Every custom field is in a section, so the group above the first section is empty.
            return null;
          }

          const isDragged = sectionDrag && drag.key === section.FieldKey;
          return (
            <React.Fragment key={section.FieldKey}>
              {sectionDrag && !isDragged && dropIndex === others.indexOf(section) && placeholder}
              <div data-drag-block style={isDragged ? DRAGGED_STYLE : undefined}>
                <Card variant="section">
                  <div data-drag-item={section.FieldKey} data-section={section.FieldKey} className="flex items-center gap-2 mb-3 cursor-grab active:cursor-grabbing" draggable onDragStart={e => handleDragStart(e, section)} onDragEnd={endDrag}>
                    <SectionTitle className="flex-1 min-w-0 truncate">{section.Label}</SectionTitle>
                    {group.Fields.length > 0 && <AddFieldButton title={t('itemTypes.addField')} onClick={() => setAddingTo(section.FieldKey)} />}
                    {renderMenu(customFields.indexOf(section), () => onRenamingChange(section.FieldKey), () => deleteSection(section, group.Fields), () => duplicateSection(section))}
                  </div>
                  {renderFields(group.Fields, endSlot)}
                  {group.Fields.length === 0 && (
                    <button type="button" onClick={() => setAddingTo(section.FieldKey)} className="w-full flex items-center justify-center gap-2 py-1.5 text-sm border border-dashed rounded-md transition focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 text-gray-500 dark:text-gray-400 border-gray-300 dark:border-gray-600 hover:text-primary-600 dark:hover:text-primary-400 hover:border-primary-500 hover:bg-gray-100 dark:hover:bg-gray-700">
                      <Icon name="plus" className="w-4 h-4" />
                      {t('itemTypes.addCustomField')}
                    </button>
                  )}
                </Card>
              </div>
            </React.Fragment>
          );
        })}
        {sectionDrag && dropIndex === others.length && placeholder}
      </div>

      <CustomFieldModal isOpen={editingField !== null} isEditMode initialLabel={editingField?.Label ?? ''} initialFieldType={editingField?.FieldType ?? FieldTypes.Text} onClose={() => setEditingField(null)} onSubmit={(label, fieldType) => {
        if (editingField) {
          onFieldUpdate(editingField.FieldKey, label, fieldType);
        }
      }} />

      <CustomFieldModal isOpen={renamingSection !== undefined} isEditMode initialLabel={renamingSection?.Label ?? ''} initialFieldType={FieldTypes.Section} onClose={() => onRenamingChange(null)} onSubmit={label => {
        if (renamingSection) {
          onFieldUpdate(renamingSection.FieldKey, label, FieldTypes.Section);
        }
      }} />

      <CustomFieldModal isOpen={addingTo !== null} initialLabel={t('items.addFieldMenu.defaultFieldLabel', { number: fieldCount + 1 })} onClose={() => setAddingTo(null)} onSubmit={(label, fieldType) => {
        if (addingTo) {
          onAddToSection(addingTo, label, fieldType);
        }
      }} />

      <FormModal
        isOpen={deletingSection !== null}
        title={t('itemTypes.deleteSectionTitle', { name: deletingSection?.section.Label ?? '' })}
        confirmText={t('common.delete')}
        cancelText={t('common.cancel')}
        confirmVariant="danger"
        iconBackgroundClass="bg-red-100 dark:bg-red-900/30"
        icon={<Icon name="exclamation" className="h-6 w-6 text-red-600 dark:text-red-400" />}
        onClose={() => setDeletingSection(null)}
        onConfirm={() => {
          if (deletingSection) {
            [deletingSection.section, ...deletingSection.fields].forEach(field => onDelete(field.FieldKey));
          }
          setDeletingSection(null);
        }}
      >
        <p className="text-sm text-gray-500 dark:text-gray-400">{t('itemTypes.deleteSectionDescription')}</p>
      </FormModal>
    </>
  );
};

export default DraggableCustomFieldsList;
