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
    | 'logo'
    | 'gecko'
    | 'trend'
    | 'theme'
    | 'market'
    | 'asset'
    | 'quote'
    | 'change'
    | 'marketStamp'
    | 'priceLink'
    | 'marketAt'
    | 'marketStale'
  >,
  env: WidgetEnvironment,
) {
  'widget'
  const dark = data.theme === 'dark' || (data.theme !== 'light' && env.colorScheme === 'dark')
  const bg = dark ? '#21211F' : '#FFFFFF'
  const mute = dark ? '#BFBBB4' : '#686761'
  return (
    <VStack
      alignment="leading"
      spacing={4}
      modifiers={[
        widgetURL(data.priceLink ?? 'kanjo:///widget'),
        containerBackground(bg, 'widget'),
        foregroundStyle(dark ? '#FFFFFF' : '#131311'),
      ]}
    >
      <HStack spacing={6}>
        {data.logo ? (
          <Image uiImage={data.logo} modifiers={[resizable(), frame({ width: 24, height: 24 }), clipShape('circle')]} />
        ) : null}
        <Text modifiers={[font({ size: 11 }), foregroundStyle(mute), lineLimit(1), minimumScaleFactor(0.6)]}>
          {data.market ?? 'Kanjo'}
        </Text>
      </HStack>
      <Spacer />
      <Text modifiers={[font({ size: 14, weight: 'medium' }), lineLimit(1), minimumScaleFactor(0.6)]}>
        {data.asset ?? 'Pinned price'}
      </Text>
      <Text modifiers={[font({ size: 26, weight: 'medium' }), lineLimit(1), minimumScaleFactor(0.5)]}>
        {data.quote ?? 'Open Kanjo'}
      </Text>
      <Text
        modifiers={[
          font({ size: 12 }),
          foregroundStyle(data.trend > 0 ? (dark ? '#FFFFFF' : '#131311') : mute),
          lineLimit(1),
          minimumScaleFactor(0.6),
        ]}
      >
        {data.change ?? ''}
      </Text>
      <Spacer />
      <Text modifiers={[font({ size: 10 }), foregroundStyle(mute), lineLimit(1), minimumScaleFactor(0.6)]}>
        {(data.marketStale ? 'Stale · ' : '') + (data.marketStamp ?? '')}
      </Text>
      <HStack spacing={3}>
        {data.gecko ? <Image uiImage={data.gecko} modifiers={[resizable(), frame({ width: 11, height: 11 })]} /> : null}
        <Link
          label="Prices by CoinGecko"
          destination="https://www.coingecko.com/?utm_source=kanjo&utm_medium=referral"
          modifiers={[font({ size: 10 }), foregroundStyle(mute), lineLimit(1), minimumScaleFactor(0.6)]}
        />
      </HStack>
    </VStack>
  )
}
export default createWidget('KanjoMarket', Market)
