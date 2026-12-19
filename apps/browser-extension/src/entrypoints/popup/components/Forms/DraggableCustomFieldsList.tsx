import { insertSectionCopy, moveCustomField, nextSectionName, sectionBlockRange, snapToFieldSlot, snapToSectionBoundary, stepCustomField } from '@aliasvault/client/items/CustomFieldSections';
import { checkboxValue, isCheckboxChecked } from '@aliasvault/client/items/fieldRules/CheckboxRules';
import { fieldErrorMessage, type FieldErrors } from '@aliasvault/client/items/fieldRules/FieldValidation';
import { FieldTypes, groupBySection } from '@aliasvault/models/vault';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import React, { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import ContextMenu, { MenuItem } from '@/entrypoints/popup/components/ContextMenu';
import ConfirmDeleteModal from '@/entrypoints/popup/components/Dialogs/ConfirmDeleteModal';
import Icon from '@/entrypoints/popup/components/Icons/Icon';

import AddFieldButton from './AddFieldButton';
import CustomFieldLabel from './CustomFieldLabel';
import CustomFieldModal from './CustomFieldModal';
import DateField from './DateField';
import { FormInput } from './FormInput';
import FormSection from './FormSection';
import HiddenField from './HiddenField';
import PasswordField from './PasswordField';

import type { FieldType } from '@aliasvault/models/vault';

/**
 * Custom field definition type
 */
export type CustomFieldDefinition = {
  tempId: string;
  label: string;
  fieldType: FieldType;
  isHidden: boolean;
  /** The stored order; the list order is what counts, and saving renumbers it. */
  displayOrder: number;
};

/**
 * Whether a custom field definition is a section header.
 */
export const isSectionDefinition = (field: CustomFieldDefinition): boolean => field.fieldType === FieldTypes.Section;

type CustomFieldMenuProps = {
  onEdit: () => void;
  onDuplicate?: () => void;
  onDelete: () => void;
  onMoveUp: (() => void) | null;
  onMoveDown: (() => void) | null;
  compact?: boolean;
};

/**
 * The "more" menu of a field or section: edit, duplicate (a section), move up or down, and delete. The moves are the
 * alternative to dragging.
 */
const CustomFieldMenu: React.FC<CustomFieldMenuProps> = ({ onEdit, onDuplicate, onDelete, onMoveUp, onMoveDown, compact }) => {
  const { t } = useTranslation();
  return (
    <ContextMenu widthClass="w-max min-w-40" renderTrigger={(triggerProps) => (
      <button type="button" onClick={triggerProps.onClick} aria-haspopup="menu" aria-expanded={triggerProps.isOpen} title={t('common.moreOptions')} className={`inline-flex items-center justify-center w-7 h-7 rounded-md text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-700 ${triggerProps.isOpen ? 'bg-gray-100 dark:bg-gray-700' : ''} ${compact ? '-my-1' : ''}`}>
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
  id: string;
  isSection: boolean;
  label: string;
  /** The ids of everything that moves along. */
  blockIds: Set<string>;
  /** Where the block was, as an index in the list without it. */
  origin: number;
  height: number;
};

/**
 * Collapses the dragged block while keeping it mounted, so the drag keeps going.
 */
const DRAGGED_STYLE: React.CSSProperties = { height: 0, margin: 0, overflow: 'hidden', opacity: 0 };

interface ICustomFieldBlockProps {
  field: CustomFieldDefinition;
  value: string;
  error?: string;
  style?: React.CSSProperties;
  onValueChange: (value: string) => void;
  /** The menu at the end of the label row. */
  menu: React.ReactNode;
}

/**
 * A custom field: its label row (the drag handle) and its input.
 */
const CustomFieldBlock: React.FC<ICustomFieldBlockProps> = ({ field, value, error, style, onValueChange, menu }) => {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef } = useDraggable({ id: field.tempId });
  const isCheckbox = field.fieldType === FieldTypes.Checkbox;
  const checked = isCheckboxChecked(value);

  /**
   * Flip a checkbox field.
   */
  const toggleCheckbox = (): void => onValueChange(checkboxValue(!checked));

  /**
   * Renders the appropriate input field based on field type
   */
  const renderFieldInput = (): React.ReactNode => {
    if (field.fieldType === FieldTypes.TextArea) {
      return (
        <textarea
          id={field.tempId}
          value={value}
          onChange={(e) => onValueChange(e.target.value)}
          rows={4}
          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md shadow-sm focus:outline-none focus:ring-primary-500 focus:border-primary-500 dark:bg-gray-700 dark:text-white"
        />
      );
    }

    if (field.fieldType === FieldTypes.Password) {
      return <PasswordField id={field.tempId} label="" value={value} onChange={onValueChange} />;
    }

    // A checkbox gets no input below its label: the box sits in the label row itself (see CustomFieldLabel).
    if (isCheckbox) {
      return null;
    }

    if (field.fieldType === FieldTypes.Date) {
      return <DateField id={field.tempId} label="" value={value} onChange={onValueChange} error={error} />;
    }

    if (field.isHidden || field.fieldType === FieldTypes.Hidden) {
      return <HiddenField id={field.tempId} label="" value={value} onChange={onValueChange} />;
    }

    return <FormInput id={field.tempId} label="" value={value} onChange={onValueChange} type="text" />;
  };

  return (
    <div ref={setNodeRef} data-drag-item={field.tempId} data-drag-block={field.tempId} style={style}>
      <div ref={setActivatorNodeRef} className="cursor-grab active:cursor-grabbing" {...attributes} {...listeners}>
        <CustomFieldLabel htmlFor={field.tempId} label={field.label} trailing={menu} checkbox={isCheckbox ? { checked, onToggle: toggleCheckbox } : undefined} />
      </div>
      {renderFieldInput()}
    </div>
  );
};

interface ISectionCardProps {
  section: CustomFieldDefinition;
  style?: React.CSSProperties;
  isEmpty: boolean;
  onAddField: () => void;
  menu: React.ReactNode;
  children: React.ReactNode;
}

/**
 * The card of a section, dragged by its title: its name plus a "+" that adds a field to it (a full-width button while it
 * is empty) and its "more" menu, then its fields.
 */
const SectionCard: React.FC<ISectionCardProps> = ({ section, style, isEmpty, onAddField, menu, children }) => {
  const { t } = useTranslation();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef } = useDraggable({ id: section.tempId });

  return (
    <div ref={setNodeRef} data-drag-block={section.tempId} style={style}>
      <FormSection
        title={(
          <span ref={setActivatorNodeRef} data-drag-item={section.tempId} data-section-id={section.tempId} className="flex-1 min-w-0 truncate cursor-grab active:cursor-grabbing" {...attributes} {...listeners}>
            {section.label}
          </span>
        )}
        actions={(
          <div className="flex items-center gap-2 font-normal">
            {/* Not bold like the card title it sits in, the same as the "+" menu of the other sections */}
            {!isEmpty && <AddFieldButton title={t('itemTypes.addField')} onClick={onAddField} />}
            {menu}
          </div>
        )}
      >
        {children}
        {isEmpty && (
          <button type="button" onClick={onAddField} className="w-full flex items-center justify-center gap-2 py-1.5 text-sm border border-dashed rounded-md transition focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 text-gray-500 dark:text-gray-400 border-gray-300 dark:border-gray-600 hover:text-primary-600 dark:hover:text-primary-400 hover:border-primary-500 hover:bg-gray-100 dark:hover:bg-gray-700">
            <Icon name="plus" className="w-4 h-4" />
            {t('itemTypes.addCustomField')}
          </button>
        )}
      </FormSection>
    </div>
  );
};

interface IDraggableCustomFieldsListProps {
  customFields: CustomFieldDefinition[];
  fieldValues: Record<string, string | string[]>;
  fieldErrors: FieldErrors;
  onFieldsReorder: (reorderedFields: CustomFieldDefinition[]) => void;
  onFieldValueChange: (tempId: string, value: string) => void;
  onFieldUpdate: (tempId: string, label: string, fieldType: FieldType) => void;
  onFieldDelete: (tempId: string) => void;
  onFieldAdd: (sectionId: string, label: string, fieldType: FieldType) => void;
  /** The section the rename dialog is open for; the item form opens it right after adding a further section. */
  renaming: string | null;
  onRenamingChange: (sectionId: string | null) => void;
}

/**
 * The custom fields editor.
 */
const DraggableCustomFieldsList: React.FC<IDraggableCustomFieldsListProps> = ({
  customFields,
  fieldValues,
  fieldErrors,
  onFieldsReorder,
  onFieldValueChange,
  onFieldUpdate,
  onFieldDelete,
  onFieldAdd,
  renaming,
  onRenamingChange,
}) => {
  const { t } = useTranslation();
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null);
  // The section the add field dialog is open for.
  const [addingTo, setAddingTo] = useState<string | null>(null);
  const renamingSection = renaming ? customFields.find((f) => f.tempId === renaming) : undefined;
  const renamingValues = useMemo(() => renamingSection ? { label: renamingSection.label, fieldType: renamingSection.fieldType } : undefined, [renamingSection]);
  // The section waiting for the user to confirm deleting it with its fields.
  const [deletingSection, setDeletingSection] = useState<{ section: CustomFieldDefinition; fields: CustomFieldDefinition[] } | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  // The drag as the event handlers see it, set at once: a quick drag can move before the next render.
  const dragRef = useRef<DragState | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const editingField = customFields.find((f) => f.tempId === editingFieldId);
  const editingValues = useMemo(
    () => editingField ? { label: editingField.label, fieldType: editingField.fieldType } : undefined,
    [editingField]
  );
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8, // 8px movement required before drag starts
      },
    }),
    useSensor(KeyboardSensor)
  );

  const others = drag ? customFields.filter((f) => !drag.blockIds.has(f.tempId)) : customFields;
  const groups = groupBySection(customFields, isSectionDefinition);

  /**
   * Delete a section with its fields: at once when it is empty, else after the user confirms.
   */
  const deleteSection = (section: CustomFieldDefinition, fields: CustomFieldDefinition[]): void => {
    if (fields.length === 0) {
      onFieldDelete(section.tempId);
    } else {
      setDeletingSection({ section, fields });
    }
  };

  /**
   * Add a copy of a section and its fields right after it, with the rename dialog open on its name. The copies get new
   * ids, so they start without values.
   */
  const duplicateSection = (section: CustomFieldDefinition): void => {
    const copyId = crypto.randomUUID();
    const name = nextSectionName(section.label, customFields.filter(isSectionDefinition).map((f) => f.label));
    onFieldsReorder(insertSectionCopy(customFields, customFields.indexOf(section), (field) => (field === section
      ? { ...field, tempId: copyId, label: name }
      : { ...field, tempId: crypto.randomUUID() }), isSectionDefinition));
    onRenamingChange(copyId);
  };

  /**
   * The menu of the field or section at `index`, with the moves it can make; `onDuplicate` is for a section.
   */
  const renderMenu = (index: number, onEdit: () => void, onRemove: () => void, onDuplicate?: () => void): React.ReactNode => {
    const up = stepCustomField(customFields, index, -1, isSectionDefinition);
    const down = stepCustomField(customFields, index, 1, isSectionDefinition);
    return <CustomFieldMenu compact={!isSectionDefinition(customFields[index])} onEdit={onEdit} onDuplicate={onDuplicate} onDelete={onRemove} onMoveUp={up && ((): void => onFieldsReorder(up))} onMoveDown={down && ((): void => onFieldsReorder(down))} />;
  };

  /**
   * The insertion index (among the entries that do not move) at a height; a section only lands between sections, a
   * field only below the first section.
   */
  const indexAt = (state: DragState, y: number): number => {
    const rows = Array.from(containerRef.current?.querySelectorAll<HTMLElement>('[data-drag-item]') ?? []).filter((el) => !state.blockIds.has(el.dataset.dragItem ?? ''));
    const index = rows.filter((el) => {
      const rect = el.getBoundingClientRect();
      return y > rect.top + rect.height / 2;
    }).length;
    const rest = customFields.filter((f) => !state.blockIds.has(f.tempId));
    return state.isSection ? snapToSectionBoundary(rest, index, isSectionDefinition, index >= state.origin) : snapToFieldSlot(rest, index, isSectionDefinition);
  };

  /**
   * The height of the pointer, or of the middle of the dragged element for a keyboard drag.
   */
  const dragY = (event: DragMoveEvent | DragEndEvent): number | null => {
    if (event.activatorEvent instanceof MouseEvent) {
      return event.activatorEvent.clientY + event.delta.y;
    }
    const rect = event.active.rect.current.translated;
    return rect ? rect.top + rect.height / 2 : null;
  };

  /**
   * Start dragging: collapse the field or section card, with a placeholder of its height where it was.
   */
  const handleDragStart = (event: DragStartEvent): void => {
    const index = customFields.findIndex((f) => f.tempId === event.active.id);
    if (index === -1) {
      return;
    }
    const field = customFields[index];
    const [start, end] = sectionBlockRange(customFields, index, isSectionDefinition);
    const block = containerRef.current?.querySelector<HTMLElement>(`[data-drag-block="${field.tempId}"]`);
    const state: DragState = { id: field.tempId, isSection: isSectionDefinition(field), label: field.label, blockIds: new Set(customFields.slice(start, end).map((f) => f.tempId)), origin: start, height: block?.offsetHeight ?? 0 };
    dragRef.current = state;
    setDrag(state);
    setDropIndex(start);
  };

  /**
   * Track the insertion index from the pointer position.
   */
  const handleDragMove = (event: DragMoveEvent): void => {
    const state = dragRef.current;
    const y = dragY(event);
    if (state !== null && y !== null) {
      setDropIndex(indexAt(state, y));
    }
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
   * Move the dragged field or section to the placeholder position: a field joins the section it lands in.
   */
  const handleDragEnd = (event: DragEndEvent): void => {
    const state = dragRef.current;
    const y = dragY(event);
    const from = state ? customFields.findIndex((f) => f.tempId === state.id) : -1;
    if (state !== null && from !== -1 && y !== null) {
      const reordered = moveCustomField(customFields, from, indexAt(state, y), isSectionDefinition);
      if (reordered.some((f, i) => f !== customFields[i])) {
        onFieldsReorder(reordered);
      }
    }
    endDrag();
  };

  if (customFields.length === 0) {
    return null;
  }

  const placeholder = <div key="drop-placeholder" style={{ height: drag?.height ?? 0 }} className="rounded-lg border-2 border-dashed border-primary-500/60 bg-primary-500/10" />;
  const fieldDrag = drag !== null && !drag.isSection;
  const sectionDrag = drag !== null && drag.isSection;

  /**
   * A field, with the placeholder before it when a dragged field would land there.
   */
  const renderField = (field: CustomFieldDefinition): React.ReactNode => (
    <React.Fragment key={field.tempId}>
      {fieldDrag && dropIndex === others.indexOf(field) && placeholder}
      <CustomFieldBlock
        field={field}
        value={(fieldValues[field.tempId] as string) || ''}
        error={fieldErrorMessage(fieldErrors, field.tempId, fieldValues[field.tempId])}
        style={fieldDrag && drag.blockIds.has(field.tempId) ? DRAGGED_STYLE : undefined}
        onValueChange={(value) => onFieldValueChange(field.tempId, value)}
        menu={renderMenu(customFields.indexOf(field), () => setEditingFieldId(field.tempId), () => onFieldDelete(field.tempId))}
      />
    </React.Fragment>
  );

  /**
   * The fields of a group, with the placeholder where a dragged field would land (its end slot is where the next group starts).
   */
  const renderFields = (fields: CustomFieldDefinition[], endSlot: number): React.ReactNode => (
    <>
      {fields.map(renderField)}
      {fieldDrag && dropIndex === endSlot && placeholder}
    </>
  );

  return (
    <>
      <DndContext sensors={sensors} onDragStart={handleDragStart} onDragMove={handleDragMove} onDragEnd={handleDragEnd} onDragCancel={endDrag}>
        <div ref={containerRef} className="space-y-4">
          {groups.map((group, index) => {
            const next = groups[index + 1]?.Section;
            const endSlot = next ? others.indexOf(next) : others.length;
            const section = group.Section;
            if (!section) {
              // Every custom field is in a section, so the group above the first section is empty.
              return null;
            }

            const isDragged = sectionDrag && drag.id === section.tempId;
            return (
              <React.Fragment key={section.tempId}>
                {sectionDrag && !isDragged && dropIndex === others.indexOf(section) && placeholder}
                <SectionCard
                  section={section}
                  style={isDragged ? DRAGGED_STYLE : undefined}
                  isEmpty={group.Fields.length === 0}
                  onAddField={() => setAddingTo(section.tempId)}
                  menu={renderMenu(customFields.indexOf(section), () => onRenamingChange(section.tempId), () => deleteSection(section, group.Fields), () => duplicateSection(section))}
                >
                  {renderFields(group.Fields, endSlot)}
                </SectionCard>
              </React.Fragment>
            );
          })}
          {sectionDrag && dropIndex === others.length && placeholder}
        </div>

        <DragOverlay dropAnimation={null} className="pointer-events-none">
          {drag && (
            <div className="inline-block rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-4 py-2 shadow-lg">
              <span className={drag.isSection ? 'text-lg font-semibold text-gray-900 dark:text-white' : 'text-sm font-medium text-gray-700 dark:text-gray-300'}>{drag.label}</span>
            </div>
          )}
        </DragOverlay>
      </DndContext>

      <CustomFieldModal
        isOpen={editingValues !== undefined}
        initialValues={editingValues}
        onClose={() => setEditingFieldId(null)}
        onSubmit={(label, fieldType) => editingFieldId && onFieldUpdate(editingFieldId, label, fieldType)}
      />

      <CustomFieldModal
        isOpen={renamingValues !== undefined}
        initialValues={renamingValues}
        onClose={() => onRenamingChange(null)}
        onSubmit={(label) => renaming && onFieldUpdate(renaming, label, FieldTypes.Section)}
      />

      <CustomFieldModal
        isOpen={addingTo !== null}
        onClose={() => setAddingTo(null)}
        onSubmit={(label, fieldType) => addingTo && onFieldAdd(addingTo, label, fieldType)}
      />

      <ConfirmDeleteModal
        isOpen={deletingSection !== null}
        onClose={() => setDeletingSection(null)}
        onConfirm={() => {
          if (deletingSection) {
            [deletingSection.section, ...deletingSection.fields].forEach((field) => onFieldDelete(field.tempId));
          }
          setDeletingSection(null);
        }}
        title={t('itemTypes.deleteSectionTitle', { name: deletingSection?.section.label ?? '' })}
        message={t('itemTypes.deleteSectionDescription')}
        confirmText={t('common.delete')}
      />
    </>
  );
};

export default DraggableCustomFieldsList;
