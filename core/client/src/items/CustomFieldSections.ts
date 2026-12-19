import { FieldTypes, isSectionField } from '@aliasvault/models/vault';

import type { Item, ItemField } from '@aliasvault/models/vault';

/*
 * Custom fields on an item form, where a section field starts a section that holds the fields below it.
 * Every custom field belongs to a section: loading an item puts the fields above the first section (items from before
 * sections) under a first section (wrapCustomFieldsInSection, run through ItemPreparation), and a field never moves
 * above the first section. Saving the item form stores that section.
 */

/**
 * The item with the custom fields above its first section put under a new first section named `sectionName`, in memory.
 */
export function wrapCustomFieldsInSection<T extends Pick<Item, 'Fields'>>(item: T, sectionName: string): T {
  const [first] = item.Fields.filter(field => field.IsCustomField).sort((a, b) => a.DisplayOrder - b.DisplayOrder);
  if (!first || isSectionField(first)) {
    return item;
  }
  const section: ItemField = { FieldKey: crypto.randomUUID(), Label: sectionName, FieldType: FieldTypes.Section, Value: '', IsHidden: false, DisplayOrder: first.DisplayOrder - 1, IsCustomField: true, EnableHistory: false };
  return { ...item, Fields: [...item.Fields, section] };
}

/**
 * Tells a section field apart from a field with a value.
 */
export type IsSection<T> = (field: T) => boolean;

/**
 * The index range [start, end) of what moves along with the entry at `index`: a section with its fields, or one field.
 */
export function sectionBlockRange<T>(fields: readonly T[], index: number, isSection: IsSection<T>): [number, number] {
  if (index < 0 || index >= fields.length || !isSection(fields[index])) {
    return [index, index + 1];
  }
  let end = index + 1;
  while (end < fields.length && !isSection(fields[end])) {
    end++;
  }
  return [index, end];
}

/**
 * The index where a moving section may land in `rest` (the list without it) that lies closest to `index`: before
 * another section or at the end. `preferLater` picks the later of two equally close spots.
 */
export function snapToSectionBoundary<T>(rest: readonly T[], index: number, isSection: IsSection<T>, preferLater = false): number {
  const boundaries = rest.flatMap((field, i) => (isSection(field) ? [i] : []));
  boundaries.push(rest.length);

  let best = boundaries[0];
  for (const boundary of boundaries) {
    const distance = Math.abs(boundary - index);
    const bestDistance = Math.abs(best - index);
    if (distance < bestDistance || (distance === bestDistance && preferLater && boundary > best)) {
      best = boundary;
    }
  }
  return best;
}

/**
 * The index where a moving field may land in `rest` (the list without it) closest to `index`: below the first section.
 */
export function snapToFieldSlot<T>(rest: readonly T[], index: number, isSection: IsSection<T>): number {
  const firstSection = rest.findIndex(isSection);
  return firstSection === -1 ? index : Math.max(index, firstSection + 1);
}

/**
 * Move the entry at `from` to `to`, an index in the list without what moves. A field joins the section it lands in; a
 * section takes its fields along and lands at the nearest section boundary.
 */
export function moveCustomField<T>(fields: readonly T[], from: number, to: number, isSection: IsSection<T>): T[] {
  if (from < 0 || from >= fields.length) {
    return [...fields];
  }
  const [start, end] = sectionBlockRange(fields, from, isSection);
  const block = fields.slice(start, end);
  const rest = [...fields.slice(0, start), ...fields.slice(end)];
  const clamped = Math.max(0, Math.min(to, rest.length));
  const target = isSection(fields[from]) ? snapToSectionBoundary(rest, clamped, isSection, clamped >= start) : snapToFieldSlot(rest, clamped, isSection);
  return [...rest.slice(0, target), ...block, ...rest.slice(target)];
}

/**
 * Move the entry at `index` one step up (-1) or down (1), or null when it cannot go that way. A field passes its neighbour
 * and at a section's edge moves into the section above or below; a section passes the section next to it, with its fields.
 */
export function stepCustomField<T>(fields: readonly T[], index: number, direction: -1 | 1, isSection: IsSection<T>): T[] | null {
  if (index < 0 || index >= fields.length) {
    return null;
  }
  const [start, end] = sectionBlockRange(fields, index, isSection);
  let to = index + direction;
  if (isSection(fields[index])) {
    if (direction === -1) {
      to = start - 1;
      while (to >= 0 && !isSection(fields[to])) {
        to--;
      }
      if (to < 0) {
        return null;
      }
    } else {
      // The next section ends up right above this one, in the list without this one.
      to = start + sectionBlockRange(fields, end, isSection)[1] - end;
    }
  }
  const moved = moveCustomField(fields, index, to, isSection);
  return moved.some((field, i) => field !== fields[i]) ? moved : null;
}

/**
 * Insert a field at the end of the section at `sectionIndex`.
 */
export function insertIntoSection<T>(fields: readonly T[], sectionIndex: number, field: T, isSection: IsSection<T>): T[] {
  const end = sectionBlockRange(fields, sectionIndex, isSection)[1];
  return [...fields.slice(0, end), field, ...fields.slice(end)];
}

/**
 * Insert a copy of the section at `sectionIndex` and its fields, each made by `copy`, right after its last field.
 */
export function insertSectionCopy<T>(fields: readonly T[], sectionIndex: number, copy: (field: T) => T, isSection: IsSection<T>): T[] {
  const [start, end] = sectionBlockRange(fields, sectionIndex, isSection);
  return [...fields.slice(0, end), ...fields.slice(start, end).map(copy), ...fields.slice(end)];
}

/**
 * The name for a new section: `base` (without a " (n)" suffix) while no section has it, else "base (1)", "base (2)" and so on.
 */
export function nextSectionName(base: string, sectionNames: readonly string[]): string {
  const taken = new Set(sectionNames);
  const name = base.replace(/ \(\d+\)$/, '');
  let candidate = name;
  for (let counter = 1; taken.has(candidate); counter++) {
    candidate = `${name} (${counter})`;
  }
  return candidate;
}
