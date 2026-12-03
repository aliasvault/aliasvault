import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';

import { FIELD_SECTIONS } from '@aliasvault/client/items/FieldSections';
import type { Item, ItemField } from '@aliasvault/models/vault';
import { FieldCategories, groupFieldsByCategory } from '@aliasvault/models/vault';

import FieldBlock from '@/components/items/details/FieldBlock';
import { ThemedText } from '@/components/themed/ThemedText';
import { ThemedView } from '@/components/themed/ThemedView';

type FieldSectionDetailsProps = {
  item: Item;
};

/** Sections with a component of their own on the item screen (LoginFields, AliasDetails). */
const OWN_COMPONENT_SECTIONS: string[] = [FieldCategories.Login, FieldCategories.Alias];

/**
 * Whether a field has a non-empty value.
 */
const hasValue = (field: ItemField): boolean => (Array.isArray(field.Value) ? field.Value : [field.Value]).some(value => value?.trim());

/**
 * One block per field section that has values.
 */
export const FieldSectionDetails: React.FC<FieldSectionDetailsProps> = ({ item }): React.ReactNode => {
  const { t } = useTranslation();
  const groupedFields = groupFieldsByCategory(item);

  return FIELD_SECTIONS.filter(section => !OWN_COMPONENT_SECTIONS.includes(section.category)).map(section => {
    const fields = (groupedFields[section.category] ?? []).filter(hasValue);
    if (fields.length === 0) {
      return null;
    }

    return (
      <ThemedView key={section.category} style={styles.section}>
        <ThemedText type="subtitle">{t(section.titleKey)}</ThemedText>
        {fields.map(field => <FieldBlock key={field.FieldKey} field={field} item={item} />)}
      </ThemedView>
    );
  });
};

const styles = StyleSheet.create({
  section: {
    gap: 8,
    paddingTop: 16,
  },
});
