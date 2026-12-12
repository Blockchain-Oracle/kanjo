import { HStack, Image, VStack, Link, Text, Spacer } from '@expo/ui/swift-ui'
import {
  clipShape,
  resizable,
  frame,
  containerBackground,
  widgetURL,
  font,
  foregroundStyle,
  lineLimit,
  minimumScaleFactor,
} from '@expo/ui/swift-ui/modifiers'
import { createWidget, type WidgetEnvironment } from 'expo-widgets'
import type { Snapshot } from './snapshot'
function Market(
  data: Pick<
    Snapshot,
    'logo' | 'trend' | 'theme' | 'market' | 'asset' | 'quote' | 'change' | 'marketStamp' | 'priceLink' | 'marketAt' | 'marketStale'
  >,
  env: WidgetEnvironment,
) {
  'widget'
  const dark = data.theme === 'dark' || (data.theme !== 'light' && env.colorScheme === 'dark')
  const bg = dark ? '#101010' : '#FAFAF7'
  const mute = dark ? '#BCBBB6' : '#4F4F4D'
  return (
    <VStack
      alignment="leading"
      spacing={4}
      modifiers={[
        widgetURL(data.priceLink ?? 'kanjo:///widget'),
        containerBackground(bg, 'widget'),
        foregroundStyle(dark ? '#F5F3EC' : '#0B0B0B'),
      ]}
    >
      <HStack spacing={6}>
        {data.logo ? <Image uiImage={data.logo} modifiers={[resizable(), frame({ width: 24, height: 24 }), clipShape('circle')]} /> : null}
        <Text modifiers={[font({ size: 11 }), foregroundStyle(mute)]}>{data.market ?? 'Kanjo'}</Text>
      </HStack>
      <Spacer />
      <Text modifiers={[font({ size: 14, weight: 'medium' }), lineLimit(1), minimumScaleFactor(0.6)]}>{data.asset ?? 'Pinned price'}</Text>
      <Text modifiers={[font({ size: 24, weight: 'semibold' }), lineLimit(1), minimumScaleFactor(0.5)]}>{data.quote ?? 'Open Kanjo'}</Text>
      <Text
        modifiers={[
          font({ size: 12 }),
          foregroundStyle(data.trend > 0 ? (dark ? '#60DE99' : '#007439') : data.trend < 0 ? (dark ? '#FF9589' : '#BD291B') : mute),
          lineLimit(1),
          minimumScaleFactor(0.6),
        ]}
      >
        {data.change ?? ''}
      </Text>
      <Spacer />
      <Text modifiers={[font({ size: 10 }), foregroundStyle(mute), lineLimit(1), minimumScaleFactor(0.6)]}>
        {(data.marketStale ? 'Saved ' : '') + (data.marketStamp ?? '')}
      </Text>
      <Link
        label="Price data by CoinGecko"
        destination="https://www.coingecko.com/?utm_source=kanjo&utm_medium=referral"
        modifiers={[font({ size: 10 }), foregroundStyle(mute), lineLimit(1), minimumScaleFactor(0.6)]}
      />
    </VStack>
  )
}
export default createWidget('KanjoMarket', Market)
