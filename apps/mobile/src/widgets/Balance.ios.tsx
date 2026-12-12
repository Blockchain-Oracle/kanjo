import { Divider, Image, HStack, VStack, Link, Text, Spacer } from '@expo/ui/swift-ui'
import {
  frame,
  resizable,
  clipShape,
  containerBackground,
  widgetURL,
  privacySensitive,
  font,
  foregroundStyle,
  lineLimit,
  minimumScaleFactor,
} from '@expo/ui/swift-ui/modifiers'
import { createWidget, type WidgetEnvironment } from 'expo-widgets'
import type { Snapshot } from './snapshot'
function Balance(data: Snapshot, env: WidgetEnvironment) {
  'widget'
  const dark = data.theme === 'dark' || (data.theme !== 'light' && env.colorScheme === 'dark')
  const bg = dark ? '#101010' : '#FAFAF7'
  const fg = dark ? '#F5F3EC' : '#0B0B0B'
  const mute = dark ? '#BCBBB6' : '#4F4F4D'
  const tone = (n: number) => (n > 0 ? (dark ? '#60DE99' : '#007439') : n < 0 ? (dark ? '#FF9589' : '#BD291B') : fg)
  const url = widgetURL('kanjo:///portfolio')
  const wide = env.widgetFamily === 'systemMedium'
  const lock = data.lockValue && !data.hidden
  const value = wide ? data.wide : data.small
  const at = data.stamp ? (data.stale ? 'Saved ' : '') + data.stamp : ''
  if (env.widgetFamily === 'accessoryInline')
    return (
      <Text modifiers={[url, privacySensitive(true)]}>
        {'Kanjo · ' + (data.network ?? 'Portfolio') + (lock ? ' ' + data.small : ' · Private')}
      </Text>
    )
  if (env.widgetFamily === 'accessoryRectangular')
    return (
      <VStack alignment="leading" spacing={1} modifiers={[url]}>
        <Text modifiers={[font({ size: 12, weight: 'medium' })]}>{data.network ?? 'Kanjo'}</Text>
        <Text modifiers={[font({ size: 16, weight: 'bold' }), privacySensitive(true), lineLimit(1), minimumScaleFactor(0.62)]}>
          {lock ? data.small : 'Balances hidden'}
        </Text>
        <Text modifiers={[font({ size: 10 }), lineLimit(1), minimumScaleFactor(0.6)]}>{at || 'Open Kanjo'}</Text>
        {lock ? <Text modifiers={[font({ size: 9 }), lineLimit(1)]}>Price data by CoinGecko</Text> : null}
      </VStack>
    )
  return (
    <HStack spacing={12} modifiers={[url, containerBackground(bg, 'widget'), foregroundStyle(fg)]}>
      <VStack alignment="leading" spacing={3}>
        <HStack>
          {data.brand ? <Image uiImage={data.brand} modifiers={[resizable(), frame({ width: 18, height: 8 })]} /> : null}
          <Text modifiers={[font({ size: 12, weight: 'semibold' })]}>{data.network ?? 'Kanjo'}</Text>
          <Spacer />
          <Text modifiers={[font({ size: 10 }), foregroundStyle(mute), privacySensitive(true)]}>{data.wallet ?? ''}</Text>
        </HStack>
        <Spacer />
        <Text modifiers={[font({ size: 11 }), foregroundStyle(mute), lineLimit(1), minimumScaleFactor(0.65)]}>
          {data.label ?? 'Portfolio'}
        </Text>
        <Text modifiers={[font({ size: 24, weight: 'semibold' }), lineLimit(1), minimumScaleFactor(0.55), privacySensitive(true)]}>
          {value ?? 'Open Kanjo'}
        </Text>
        <Text
          modifiers={[
            font({ size: 11, weight: 'medium' }),
            foregroundStyle(tone(data.pnlDirection)),
            lineLimit(1),
            minimumScaleFactor(0.65),
            privacySensitive(true),
          ]}
        >
          {data.line ?? ''}
        </Text>
        {wide && data.second ? (
          <Text
            modifiers={[
              font({ size: 11, weight: 'medium' }),
              foregroundStyle(tone(data.realisedDirection)),
              lineLimit(1),
              minimumScaleFactor(0.65),
              privacySensitive(true),
            ]}
          >
            {data.second}
          </Text>
        ) : null}
        <Spacer />
        {at ? <Text modifiers={[font({ size: 10 }), foregroundStyle(mute), lineLimit(1), minimumScaleFactor(0.65)]}>{at}</Text> : null}
        <Link
          destination="https://www.coingecko.com/?utm_source=kanjo&utm_medium=referral"
          label="Price data by CoinGecko"
          modifiers={[font({ size: 10 }), foregroundStyle(mute), lineLimit(1), minimumScaleFactor(0.65)]}
        />
      </VStack>
      {wide ? <Divider /> : null}
      {wide ? (
        <VStack alignment="leading" spacing={5}>
          <Text modifiers={[font({ size: 11 }), foregroundStyle(mute)]}>{data.heading ?? 'Market · 24h'}</Text>
          {(data.rows ?? []).map((row) => (
            <HStack key={row.symbol} spacing={4} modifiers={[privacySensitive(true)]}>
              {row.logo ? (
                <Image uiImage={row.logo} modifiers={[resizable(), frame({ width: 17, height: 17 }), clipShape('circle')]} />
              ) : null}
              <Text modifiers={[font({ size: 11, weight: 'medium' }), lineLimit(1), minimumScaleFactor(0.65)]}>{row.symbol}</Text>
              <Spacer />
              <Text
                modifiers={[
                  font({ size: 11, weight: 'semibold' }),
                  foregroundStyle(tone(row.direction)),
                  lineLimit(1),
                  minimumScaleFactor(0.55),
                ]}
              >
                {row.value}
              </Text>
            </HStack>
          ))}
          <Spacer />
          <HStack spacing={12}>
            <Link label="Scan" destination="kanjo:///scan" modifiers={[font({ size: 13, weight: 'semibold' })]} />
            <Link label="Request" destination="kanjo:///request" modifiers={[font({ size: 13, weight: 'semibold' })]} />
          </HStack>
        </VStack>
      ) : null}
    </HStack>
  )
}
export default createWidget('KanjoBalance', Balance)
