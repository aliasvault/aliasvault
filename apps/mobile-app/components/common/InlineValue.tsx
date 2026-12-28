import React from 'react';
import { Text } from 'react-native';

import { useColors } from '@/hooks/useColorScheme';

/**
 * A value inside a sentence, such as a username, set apart in bold. No background: nested text cannot have padding or rounded corners.
 * Other platform implementations: InlineValue.tsx (web, browser extension).
 */
export function InlineValue({ children }: { children?: React.ReactNode }): React.ReactNode {
  const colors = useColors();
  return <Text style={{ color: colors.text, fontWeight: '700' }}>{children}</Text>;
}
