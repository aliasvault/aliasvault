import { groupFilledCustomFieldsBySection } from '@aliasvault/models/vault';
import { StyleSheet } from 'react-native';

import FieldBlock from '@/components/items/details/FieldBlock';
import { ThemedText } from '@/components/themed/ThemedText';
import { ThemedView } from '@/components/themed/ThemedView';

import type { Item } from '@aliasvault/models/vault';

type CustomFieldsSectionProps = {
  item: Item;
};

/**
 * The filled custom fields of an item (as prepareItemForDisplay returns it), one titled block per section.
 */
export const CustomFieldsSection: React.FC<CustomFieldsSectionProps> = ({ item }): React.ReactNode => {
  return groupFilledCustomFieldsBySection(item).map(group => (
    <ThemedView key={group.Section?.FieldKey} style={styles.section}>
      <ThemedText type="subtitle">{group.Section?.Label}</ThemedText>
      {group.Fields.map(field => <FieldBlock key={field.FieldKey} field={field} item={item} />)}
    </ThemedView>
  ));
};

const styles = StyleSheet.create({
  section: {
    gap: 8,
    paddingTop: 16,
  },
});
