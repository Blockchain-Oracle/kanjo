import { useAssetBalance, useSend } from '@kanjo/api-client'
import { CLUSTERS, transferEntry } from '@kanjo/domain'
import { router, useIsFocused, useLocalSearchParams, usePreventRemove } from 'expo-router'
import { useState } from 'react'
import { Keyboard } from 'react-native'

import { api, queries } from '@/lib/api'
import { useActiveWallet, usePrefs } from '@/lib/prefs'
import { useSendStores } from '@/lib/send'
import { isSignedIn, useSession } from '@/lib/session'
import { useNow } from '@/lib/view'
import { Button } from '@/ui/parts'
import { Screen } from '@/ui/screen'
import { SendAmount } from '@/ui/send-amount'
import { SendRecipient } from '@/ui/send-recipient'
import { T } from '@/ui/text'

export default function Send() {
  const { to, resume } = useLocalSearchParams<{ to?: string; resume?: string }>()
  const { cluster, currency, hidden } = usePrefs()
  const wallet = useActiveWallet()
  const sender = wallet?.cluster === cluster ? wallet.address : undefined
  const session = useSession()
  const now = useNow(5000)
  const verified = isSignedIn(sender, session) && Date.parse(session?.expiresAt ?? '') > now
  const stores = useSendStores(cluster, verified ? sender : undefined, resume)
  const balance = useAssetBalance(queries, cluster, hidden ? '' : (sender ?? ''), CLUSTERS[cluster].usdcMint)
  const s = useSend({
    ...stores,
    api,
    cluster,
    sender,
    verified,
    fiatCurrency: currency,
    initial: to,
    available: balance.available,
    open: (id) => router.push({ pathname: '/r/[id]', params: { id } }),
    setup: () => router.push({ pathname: '/connect', params: { then: '/send?resume=' + stores.draft.get().key } }),
  })

  // A change of wallet, network or scanned destination needs a new choice, even with a saved amount.
  const [chosen, setChosen] = useState<string>()
  const recipient = [cluster, sender, verified, s.to].join('/')
  const enteringAmount = chosen === recipient
  const change = () => setChosen(undefined)
  const focused = useIsFocused()
  usePreventRemove(focused && enteringAmount, change)

  function digit(key: string) {
    const current = stores.draft.get().amount
    if (key === '⌫') return s.edit({ amount: current.slice(0, -1) })
    const amount = key === '.' ? (current || '0') + '.' : current === '0' ? key : current + key
    if (transferEntry.test(amount)) s.edit({ amount })
  }

  // Guests can connect with an empty draft, or choose a valid recipient and enter an amount first.
  const choosing = !enteringAmount && !s.reviewed && (verified || s.valid)
  function proceed() {
    Keyboard.dismiss()
    if (choosing) {
      if (s.valid && !s.busy) setChosen(recipient)
    } else void s.review()
  }

  return (
    <Screen
      key={enteringAmount ? 'amount' : 'recipient'}
      kind="pushed"
      title={enteringAmount ? '' : 'Send USDC'}
      back={enteringAmount ? change : '/'}
      prices
      dock={
        <>
          {!!s.message && (
            <T role="bodySm" tone="fail" accessibilityRole="alert">
              {s.message}
            </T>
          )}
          <Button disabled={choosing ? !s.valid : s.disabled} busy={s.busy} onPress={proceed}>
            {choosing ? 'Choose recipient' : s.action}
          </Button>
          {s.reviewed && (
            <Button
              kind="secondary"
              onPress={() => {
                s.reset()
                change()
              }}
            >
              Start another send
            </Button>
          )}
        </>
      }
    >
      {enteringAmount ? (
        <SendAmount s={s} balance={balance} sender={sender} now={now} change={change} digit={digit} />
      ) : (
        <SendRecipient s={s} verified={verified} />
      )}
    </Screen>
  )
}
