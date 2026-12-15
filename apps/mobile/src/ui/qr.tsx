import { qrPath } from '@kanjo/domain'
import { useMemo } from 'react'
import { View } from 'react-native'
import Svg, { Path, Rect } from 'react-native-svg'
export function QR({ url, label }: { url: string; label: string }) {
  const { path, size } = useMemo(() => qrPath(url), [url])
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={{
        alignSelf: 'center',
        maxWidth: '100%',
        backgroundColor: '#ffffff',
        width: 228,
        aspectRatio: 1,
        borderRadius: 18,
        overflow: 'hidden',
      }}
    >
      <Svg width="100%" height="100%" viewBox={'0 0 ' + size + ' ' + size}>
        <Rect width={size} height={size} fill="white" />
        <Path d={path} fill="#131311" />
      </Svg>
    </View>
  )
}
