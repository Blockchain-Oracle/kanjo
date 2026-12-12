import { Text, HStack, VStack, Image, Spacer } from '@expo/ui/swift-ui'
import { font, foregroundStyle, padding, privacySensitive, lineLimit, minimumScaleFactor } from '@expo/ui/swift-ui/modifiers'
import { createLiveActivity, type LiveActivityEnvironment } from 'expo-widgets'
export type WaitingState = { network: string; amount: string; status: string; detail: string; settled: boolean }
function PaymentWaiting(p: WaitingState, env: LiveActivityEnvironment) {
  'widget'
  const accent = env.isLuminanceReduced ? '#FFFFFF' : env.colorScheme === 'dark' ? '#FF824C' : '#A13709'
  const status = env.isStale && !p.settled ? 'Open to check payment' : p.status
  return {
    banner: (
      <HStack spacing={12} modifiers={[padding({ all: 16 })]}>
        <Image systemName={p.settled ? 'checkmark.circle' : 'clock'} color={accent} />
        <VStack alignment="leading" spacing={4}>
          <Text modifiers={[font({ size: 12, weight: 'medium' })]}>{'Kanjo · ' + p.network}</Text>
          <Text modifiers={[font({ size: 18, weight: 'semibold' }), lineLimit(1), minimumScaleFactor(0.7)]}>{status}</Text>
          <Text modifiers={[font({ size: 12 })]}>{p.detail}</Text>
        </VStack>
        <Spacer />
        <Text modifiers={[font({ size: 16, weight: 'semibold' }), privacySensitive(true), lineLimit(1), minimumScaleFactor(0.6)]}>
          {p.amount}
        </Text>
      </HStack>
    ),
    compactLeading: <Image systemName={p.settled ? 'checkmark.circle' : 'clock'} color={accent} />,
    compactTrailing: <Text modifiers={[font({ size: 12, weight: 'semibold' })]}>{p.network}</Text>,
    minimal: <Image systemName={p.settled ? 'checkmark.circle' : 'clock'} color={accent} />,
    expandedLeading: <Text modifiers={[foregroundStyle(accent)]}>{'Kanjo · ' + p.network}</Text>,
    expandedTrailing: <Text modifiers={[privacySensitive(true)]}>{p.amount}</Text>,
    expandedBottom: (
      <VStack>
        <Text modifiers={[font({ weight: 'semibold' })]}>{status}</Text>
        <Text>{p.detail}</Text>
      </VStack>
    ),
  }
}
export default createLiveActivity('KanjoWaiting', PaymentWaiting)
