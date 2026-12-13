import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Platform, StyleSheet, Text, TextInput, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';

import { useColors } from '@/hooks/useColorScheme';

type SearchFieldProps = {
  placeholder: string;
  value?: string;
  onChangeText?: (text: string) => void;
  /** Makes the field a button that looks like a search field, for opening a separate search screen. */
  onPress?: () => void;
  autoFocus?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  clearTestID?: string;
};

/**
 * The search field of the app: a bordered input with a search icon and a clear button.
 */
export function SearchField({ placeholder, value = '', onChangeText, onPress, autoFocus = false, style, testID, clearTestID }: SearchFieldProps): React.ReactNode {
  const colors = useColors();
  const styles = StyleSheet.create({
    // As tall as the field and as wide as the space kept free for it, so it is easy to hit.
    clearButton: {
      alignItems: 'center',
      bottom: 0,
      justifyContent: 'center',
      position: 'absolute',
      right: 0,
      top: 0,
      width: 44,
    },
    clearButtonText: {
      color: colors.textMuted,
      fontSize: 20,
    },
    container: {
      position: 'relative',
    },
    icon: {
      left: 12,
      position: 'absolute',
      top: 11,
      zIndex: 1,
    },
    input: {
      backgroundColor: colors.accentBackground,
      borderColor: colors.accentBorder,
      borderRadius: 8,
      borderWidth: 1,
      color: colors.text,
      fontSize: 16,
      height: 40,
      paddingLeft: 40,
      paddingRight: Platform.OS === 'android' ? 44 : 12,
    },
    placeholderOnly: {
      justifyContent: 'center',
    },
    placeholderText: {
      color: colors.textMuted,
      fontSize: 16,
    },
  });

  const icon = <MaterialIcons name="search" size={20} color={colors.textMuted} style={styles.icon} />;

  if (onPress) {
    return (
      <TouchableOpacity style={[styles.container, style]} onPress={onPress} activeOpacity={0.6} hitSlop={8} testID={testID} accessibilityRole="button" accessibilityLabel={placeholder}>
        {icon}
        <View style={[styles.input, styles.placeholderOnly]} pointerEvents="none">
          <Text style={styles.placeholderText} numberOfLines={1}>{placeholder}</Text>
        </View>
      </TouchableOpacity>
    );
  }

  return (
    <View style={[styles.container, style]}>
      {icon}
      <TextInput
        style={styles.input}
        placeholder={placeholder}
        placeholderTextColor={colors.placeholder}
        value={value}
        autoFocus={autoFocus}
        autoCorrect={false}
        autoCapitalize="none"
        multiline={false}
        numberOfLines={1}
        onChangeText={onChangeText}
        clearButtonMode={Platform.OS === 'ios' ? 'while-editing' : 'never'}
        testID={testID}
      />
      {Platform.OS === 'android' && value.length > 0 && (
        <TouchableOpacity style={styles.clearButton} onPress={() => onChangeText?.('')} hitSlop={8} testID={clearTestID}>
          <Text style={styles.clearButtonText}>×</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}
