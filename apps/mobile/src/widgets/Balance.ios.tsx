import { ZStack, Circle, Rectangle, Divider, Image, HStack, VStack, Link, Text, Spacer } from '@expo/ui/swift-ui'
import {
  frame,
  padding,
  background,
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
  const bg = dark ? '#21211F' : '#FFFFFF'
  const fg = dark ? '#FFFFFF' : '#131311'
  const mute = dark ? '#BFBBB4' : '#686761'
  const tone = (n: number) => (n < 0 ? mute : fg)
  const network = data.network === 'Devnet' ? 'Test money' : data.network
  const url = widgetURL('kanjo:///portfolio')
  const wide = env.widgetFamily === 'systemMedium'
  const lock = data.lockValue && !data.hidden
  const value = wide ? data.wide : data.small
  const at = data.stamp ? (data.stale ? 'Stale · ' : '') + data.stamp : ''
  if (env.widgetFamily === 'accessoryInline')
    return (
      <Text modifiers={[url, privacySensitive(true)]}>
        {'Kanjo · ' + (network ?? 'Portfolio') + (lock ? ' ' + data.small : ' · Private')}
      </Text>
    )
  if (env.widgetFamily === 'accessoryRectangular')
    return (
      <VStack alignment="leading" spacing={1} modifiers={[url]}>
        <Text modifiers={[font({ size: 12, weight: 'medium' })]}>{network ?? 'Kanjo'}</Text>
        <Text
          modifiers={[
            font({ size: 16, weight: 'medium' }),
            privacySensitive(true),
            lineLimit(1),
            minimumScaleFactor(0.62),
          ]}
        >
          {lock ? data.small : 'Balances hidden'}
        </Text>
        <Text modifiers={[font({ size: 10 }), lineLimit(1), minimumScaleFactor(0.6)]}>{at || 'Open Kanjo'}</Text>
        {lock ? <Text modifiers={[font({ size: 9 }), lineLimit(1)]}>Prices by CoinGecko</Text> : null}
      </VStack>
    )
  return (
    <HStack spacing={12} modifiers={[url, containerBackground(bg, 'widget'), foregroundStyle(fg)]}>
      <VStack alignment="leading" spacing={3}>
        <HStack>
          <ZStack>
            <Circle modifiers={[frame({ width: 15, height: 15 }), foregroundStyle(fg)]} />
            <Rectangle modifiers={[frame({ width: 2, height: 15 }), foregroundStyle(bg)]} />
          </ZStack>
          <Text modifiers={[font({ size: 12, weight: 'medium' }), lineLimit(1), minimumScaleFactor(0.65)]}>Kanjo</Text>
          <Spacer />
          <Text
            modifiers={[
              font({ size: 10 }),
              foregroundStyle(data.network === 'Devnet' ? (dark ? '#EAD09C' : '#7A4A08') : mute),
              lineLimit(1),
              minimumScaleFactor(0.6),
              padding({ horizontal: 5, vertical: 2 }),
              background(data.network === 'Devnet' ? (dark ? '#302819' : '#F4EBD8') : dark ? '#30302E' : '#F5F4F0'),
              clipShape('capsule'),
            ]}
          >
            {network ?? ''}
          </Text>
        </HStack>
        <Spacer />
        <Text
          modifiers={[
            font({ size: 11 }),
            foregroundStyle(mute),
            privacySensitive(true),
            lineLimit(1),
            minimumScaleFactor(0.6),
          ]}
        >
          {(data.wallet ? data.wallet + ' · ' : '') + (data.label ?? 'Portfolio')}
        </Text>
        <Text
          modifiers={[
            font({ size: 26, weight: 'medium' }),
            lineLimit(1),
            minimumScaleFactor(0.55),
            privacySensitive(true),
          ]}
        >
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
        {at ? (
          <Text modifiers={[font({ size: 10 }), foregroundStyle(mute), lineLimit(1), minimumScaleFactor(0.65)]}>
            {at}
          </Text>
        ) : null}
        <HStack spacing={3}>
          {data.gecko ? (
            <Image uiImage={data.gecko} modifiers={[resizable(), frame({ width: 11, height: 11 })]} />
          ) : null}
          <Link
            destination="https://www.coingecko.com/?utm_source=kanjo&utm_medium=referral"
            label="Prices by CoinGecko"
            modifiers={[font({ size: 10 }), foregroundStyle(mute), lineLimit(1), minimumScaleFactor(0.65)]}
          />
        </HStack>
      </VStack>
      {wide ? <Divider /> : null}
      {wide ? (
        <VStack alignment="leading" spacing={5}>
          <Text modifiers={[font({ size: 11 }), foregroundStyle(mute)]}>{data.heading ?? 'Market · 24h'}</Text>
          {(data.rows ?? []).map((row) => (
            <HStack key={row.symbol} spacing={4} modifiers={[privacySensitive(true)]}>
              {row.logo ? (
                <Image
                  uiImage={row.logo}
                  modifiers={[resizable(), frame({ width: 17, height: 17 }), clipShape('circle')]}
                />
              ) : null}
              <Text modifiers={[font({ size: 11, weight: 'medium' }), lineLimit(1), minimumScaleFactor(0.65)]}>
                {row.symbol}
              </Text>
              <Spacer />
              <Text
                modifiers={[
                  font({ size: 11, weight: 'medium' }),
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
            <Link
              label="Get paid"
              destination="kanjo:///request"
              modifiers={[font({ size: 12, weight: 'medium' }), lineLimit(1), minimumScaleFactor(0.7)]}
            />
            <Link label="Pay" destination="kanjo:///scan" modifiers={[font({ size: 12, weight: 'medium' })]} />
          </HStack>
        </VStack>
      ) : null}
    </HStack>
  )
}
export default createWidget('KanjoBalance', Balance)
