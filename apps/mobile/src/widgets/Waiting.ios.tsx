import { Text, HStack, VStack, Image, Spacer } from '@expo/ui/swift-ui'
import {
  font,
  foregroundStyle,
  padding,
  privacySensitive,
  lineLimit,
  minimumScaleFactor,
} from '@expo/ui/swift-ui/modifiers'
import { createLiveActivity, type LiveActivityEnvironment } from 'expo-widgets'
export type WaitingState = { network: string; amount: string; status: string; detail: string; settled: boolean }
function PaymentWaiting(p: WaitingState, env: LiveActivityEnvironment) {
  'widget'
  const dark = env.isLuminanceReduced || env.colorScheme === 'dark'
  const accent = dark ? '#FFFFFF' : '#131311'
  const network = p.network === 'Devnet' ? 'Test money' : p.network
  const status = env.isStale && !p.settled ? 'Open to check payment' : p.status
  return {
    banner: (
      <HStack spacing={12} modifiers={[padding({ all: 16 })]}>
        <Image systemName={p.settled ? 'checkmark.circle' : 'clock'} color={accent} />
        <VStack alignment="leading" spacing={4}>
          <Text modifiers={[font({ size: 12, weight: 'medium' })]}>{'Kanjo · ' + network}</Text>
          <Text modifiers={[font({ size: 16, weight: 'medium' }), lineLimit(1), minimumScaleFactor(0.6)]}>
            {status}
          </Text>
          <Text modifiers={[font({ size: 12 })]}>{p.detail}</Text>
        </VStack>
        <Spacer />
        <Text
          modifiers={[
            font({ size: 16, weight: 'medium' }),
            privacySensitive(true),
            lineLimit(1),
            minimumScaleFactor(0.6),
          ]}
        >
          {p.amount}
        </Text>
      </HStack>
    ),
    compactLeading: <Image systemName={p.settled ? 'checkmark.circle' : 'clock'} color="#FFFFFF" />,
    compactTrailing: (
      <Text modifiers={[font({ size: 12, weight: 'medium' }), lineLimit(1), minimumScaleFactor(0.6)]}>{network}</Text>
    ),
    minimal: <Image systemName={p.settled ? 'checkmark.circle' : 'clock'} color="#FFFFFF" />,
    expandedLeading: <Text modifiers={[foregroundStyle('#FFFFFF')]}>{'Kanjo · ' + network}</Text>,
    expandedTrailing: (
      <Text modifiers={[privacySensitive(true), lineLimit(1), minimumScaleFactor(0.55)]}>{p.amount}</Text>
    ),
    expandedBottom: (
      <VStack>
        <Text modifiers={[font({ weight: 'medium' })]}>{status}</Text>
        <Text>{p.detail}</Text>
      </VStack>
    ),
  }
}
export default createLiveActivity('KanjoWaiting', PaymentWaiting)
