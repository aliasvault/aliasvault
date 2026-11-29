import { StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/hooks/useColorScheme';

type StepProgressProps = {
  step: number;
  total: number;
  label: string;
};

/**
 * Progress through a wizard: one bar segment per step, filled up to the current one, with a label below.
 */
export function StepProgress({ step, total, label }: StepProgressProps): React.ReactNode {
  const colors = useColors();

  const styles = StyleSheet.create({
    bar: {
      borderRadius: 999,
      flex: 1,
      height: 6,
    },
    label: {
      color: colors.textMuted,
      fontSize: 12,
      marginBottom: 16,
      marginTop: 8,
    },
    row: {
      flexDirection: 'row',
      gap: 8,
    },
  });

  return (
    <View>
      <View style={styles.row} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {Array.from({ length: total }, (_, index) => (
          <View key={index} style={[styles.bar, { backgroundColor: index < step ? colors.primary : colors.accentBorder }]} />
        ))}
      </View>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}
