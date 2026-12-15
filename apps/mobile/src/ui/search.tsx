import { TextInput, View, type TextInputProps } from 'react-native'
import { useEmber } from '@/lib/theme'
import { Icon } from './marks'
import { IconButton } from './parts'
import { FACE } from './text'

export function SearchField({
  value,
  onChangeText,
  placeholder,
  accessibilityLabel = placeholder,
  ...props
}: TextInputProps) {
  const p = useEmber()
  return (
    <View
      style={{
        flexGrow: 1,
        flexShrink: 1,
        flexBasis: 0,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingLeft: 16,
        paddingRight: value ? 0 : 12,
        borderRadius: 32,
        backgroundColor: p.inset,
        minHeight: 48,
      }}
    >
      <Icon name="magnifying-glass" color={p.fg3} />
      <TextInput
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        accessibilityLabel={accessibilityLabel}
        placeholder={placeholder}
        placeholderTextColor={p.fg3}
        value={value}
        onChangeText={onChangeText}
        style={{
          flex: 1,
          minHeight: 48,
          color: p.fg,
          fontFamily: FACE[400],
          fontSize: 15,
          padding: 0,
          letterSpacing: 0.29,
        }}
        {...props}
      />
      {!!value && <IconButton glyph="x" label="Clear search" onPress={() => onChangeText?.('')} />}
    </View>
  )
}
