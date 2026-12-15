import type { useAssetBalance, useSend } from '@kanjo/api-client'
import {
  CLUSTERS,
  FIAT_MINOR_DIGITS,
  formatUnits,
  money,
  rateProblem,
  sendFiatMinor,
  shortAddress,
  transferBase,
} from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'
import { useFocusEffect } from 'expo-router'
import { useCallback } from 'react'
import { BackHandler, TextInput, View, useWindowDimensions } from 'react-native'

import { queries } from '@/lib/api'
import { LOCALE, usePrefs } from '@/lib/prefs'
import { Avatar, Inset, Keypad, Logo, MoneyDisplay, Row, Spread, Stack, TextButton } from './parts'
import { T, UNSEEN } from './text'

type Props = {
  s: ReturnType<typeof useSend>
  balance: ReturnType<typeof useAssetBalance>
  sender?: string
  now: number
  change: () => void
  digit: (key: string) => void
}

export function SendAmount({ s, balance, sender, now, change, digit }: Props) {
  const compact = useWindowDimensions().width < 360
  const { cluster, currency, hidden } = usePrefs()
  const rates = useQuery({ ...queries.rates(), refetchInterval: 30000 })
  const rate = rates.data?.value.usdc[currency]
  const sourceAt = rates.data?.value.usdcUpdatedAt
  const base = transferBase(s.amount)
  const estimate =
    base && rate && !rates.isError && !rates.data?.stale && !rateProblem({ value: rate, sourceAt }, now)
      ? money(Number(formatUnits(sendFiatMinor(base, currency, rate), FIAT_MINOR_DIGITS[currency])), currency, LOCALE)
      : null
  const name = s.contact?.name || shortAddress(s.to)
  const amount = s.amount.startsWith('.') ? '0' + s.amount : s.amount || '0.00'
  const decimals = amount.match(/\.\d{2}$/)?.[0] ?? ''
  const available = balance.available
  const size = compact ? 34 : 40

  // A direct link may have no previous route for Android's hardware Back to pop.
  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        change()
        return true
      })
      return () => subscription.remove()
    }, [change]),
  )

  return (
    <Stack gap={9} style={{ flexGrow: 1 }}>
      <Spread style={{ gap: compact ? 7 : 12 }}>
        <Avatar address={Array.from(name)[0]} size={size} />
        <View style={{ flex: 1 }}>
          <T
            role="titleLg"
            accessibilityRole="header"
            accessibilityLabel={s.contact ? 'Send to ' + name : 'Send to ' + s.to}
            numberOfLines={1}
            minimumFontScale={s.contact ? 0.6 : undefined}
          >
            Send to {name}
          </T>
          {s.contact && <T role="rowSub">{shortAddress(s.to)}</T>}
        </View>
        <TextButton label="Change recipient" style={{ minHeight: 48, flexShrink: 0 }} onPress={change}>
          Change
        </TextButton>
      </Spread>

      <Stack gap={8} style={{ paddingTop: 8 }}>
        <View style={{ minHeight: 48, justifyContent: 'center' }}>
          <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <MoneyDisplay center text={amount.slice(0, amount.length - decimals.length)} decimals={decimals} />
          </View>
          <TextInput
            accessibilityLabel="USDC amount"
            accessibilityValue={{ text: amount + ' USDC' }}
            keyboardType="decimal-pad"
            showSoftInputOnFocus={false}
            caretHidden
            selectionColor="transparent"
            editable={!s.busy}
            value={s.amount}
            maxLength={21}
            onChangeText={(value) => s.edit({ amount: value.replace(',', '.') })}
            style={{
              position: 'absolute',
              inset: 0,
              color: UNSEEN,
              letterSpacing: 0,
              padding: 0,
              minHeight: 48,
            }}
          />
        </View>
        <T role="body" tone="fg3" tnum accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>
          {estimate ? 'USDC · About ' + estimate : 'USDC'}
        </T>
        {!!s.amountError && (
          <T role="bodySm" tone="fail" accessibilityRole="alert" style={{ textAlign: 'center' }}>
            {s.amountError}
          </T>
        )}
      </Stack>

      {sender && (
        <>
          <Inset style={{ paddingVertical: 5, minHeight: 68, justifyContent: 'center' }}>
            <Row
              inset
              lead={<Logo size={size} symbol="USDC" src={rates.data?.value.coins['usd-coin']?.image} />}
              title="USD Coin"
              sub={
                hidden
                  ? 'Balance hidden'
                  : available != null
                    ? available + ' USDC available'
                    : balance.amount != null
                      ? balance.amount + ' USDC held'
                      : 'Balance unavailable'
              }
              end={
                !s.busy && available && transferBase(available) ? (
                  <TextButton
                    label="Use all available USDC"
                    style={{ minHeight: 48, minWidth: 48 }}
                    onPress={() => s.edit({ amount: available })}
                  >
                    Max
                  </TextButton>
                ) : balance.unavailable ? (
                  <TextButton label="Retry balance" style={{ minHeight: 48 }} onPress={balance.retry}>
                    Retry
                  </TextButton>
                ) : null
              }
            />
          </Inset>
          <T role="rowSub" style={{ textAlign: 'center' }}>
            From {shortAddress(sender)} · Solana {CLUSTERS[cluster].label}
          </T>
        </>
      )}
      {!!s.problem && (
        <>
          <T role="bodySm" tone="fail" accessibilityRole="alert">
            {s.problem}
          </T>
          {s.canRetry && (
            <TextButton style={{ minHeight: 48 }} onPress={s.retry}>
              Check again
            </TextButton>
          )}
        </>
      )}
      <View style={{ marginTop: 'auto' }}>
        <Keypad disabled={s.busy} press={digit} />
      </View>
    </Stack>
  )
}
