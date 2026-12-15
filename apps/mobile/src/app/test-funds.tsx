/**
 * The Devnet faucet (S02 check 27), a drawer over the page that asked: one tap drips test USDC and SOL
 * into your own wallet while the drawer reads its real Devnet balance and says what landed. `then` is
 * the task that sent the person here. A test wallet never needs it: it tops up where it is
 * (ui/test-money.tsx). Circle's and Solana's own faucets stay as the way round a limit.
 */
import { sayProblem, useFaucet } from '@kanjo/api-client'
import { FAUCETS, isInternalPath, withThen, type TestFund } from '@kanjo/domain'
import * as Clipboard from 'expo-clipboard'
import { Redirect, router, useLocalSearchParams, type Href } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { useState } from 'react'
import { View } from 'react-native'

import { api, queries } from '@/lib/api'
import { setPrefs, useActiveWallet, usePrefs } from '@/lib/prefs'
import { isSignedIn, useSession } from '@/lib/session'
import { useOnline, useView } from '@/lib/view'
import { Button, Logo, Problem, Row, TextButton } from '@/ui/parts'
import { SheetPage } from '@/ui/sheet'
import { T } from '@/ui/text'

export default function Faucet() {
  const params = useLocalSearchParams<{ then?: string }>()
  const then = isInternalPath(params.then) ? params.then : undefined
  const { cluster } = usePrefs()
  const wallet = useActiveWallet()
  if (cluster === 'mainnet')
    return (
      <SheetPage title="Devnet faucet">
        <View style={{ gap: 14 }}>
          <T role="bodySm">The faucet works on Devnet. Your real money stays where it is.</T>
          <Button onPress={() => setPrefs({ cluster: 'devnet' })}>Switch to Devnet</Button>
        </View>
      </SheetPage>
    )
  const here = withThen('/test-funds', then)
  if (!wallet) return <Redirect href={`/connect?then=${encodeURIComponent(here)}` as Href} />
  // A new wallet starts a new watch: its first read is its own baseline.
  return <Drip key={wallet.address} address={wallet.address} then={then} here={here} />
}

function Drip({ address, then, here }: { address: string; then: string | undefined; here: string }) {
  const { locale } = useView()
  const online = useOnline()
  const signed = isSignedIn(address, useSession())
  const { rows, ready, blind, drip } = useFaucet({ api, queries, wallet: address, locale, online })
  const [issue, setIssue] = useState('')
  const [copied, setCopied] = useState(false)
  const open = async (which: TestFund) => {
    try {
      await Clipboard.setStringAsync(address)
      setCopied(true)
      await WebBrowser.openBrowserAsync(FAUCETS[which], {
        presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
      })
    } catch {
      setIssue('That faucet didn’t open. Try again.')
    }
  }
  const carryOn = ready && then
  return (
    <SheetPage title="Devnet faucet">
      <View style={{ gap: 14 }}>
        <T role="bodySm">Free test tokens, no cash value.</T>
        <View>
          {rows.map((row) => (
            <Row
              key={row.which}
              lead={<Logo src={row.image} symbol={row.symbol} size={40} />}
              title={row.title}
              sub={row.sub}
              end={
                <T role="rowTitle" tnum>
                  {row.amount}
                </T>
              }
            />
          ))}
        </View>
        {blind ? <Problem>Your Devnet balance can’t be read right now. It keeps checking.</Problem> : null}
        {drip.error ? (
          <Problem>{sayProblem(drip.error, 'The faucet didn’t answer. Try again, or use one below.')}</Problem>
        ) : null}
        {issue ? <Problem>{issue}</Problem> : null}
        <View style={{ gap: 8 }}>
          {carryOn ? <Button onPress={() => router.dismissTo(then as Href)}>Continue</Button> : null}
          {signed ? (
            <Button
              kind={carryOn ? 'secondary' : undefined}
              busy={drip.isPending}
              disabled={drip.isPending || !online}
              onPress={() => drip.mutate()}
            >
              {drip.isPending ? 'On its way…' : drip.isSuccess ? 'Drip more' : 'Drip test tokens'}
            </Button>
          ) : (
            <Button onPress={() => router.replace({ pathname: '/connect', params: { then: here } })}>
              Sign in to use the faucet
            </Button>
          )}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', columnGap: 12 }}>
          <T role="bodySm" accessibilityLiveRegion="polite">
            {copied ? 'Address copied' : 'Get more from'}
          </T>
          <TextButton onPress={() => void open('usdc')}>Circle</TextButton>
          <TextButton onPress={() => void open('sol')}>Solana</TextButton>
        </View>
      </View>
    </SheetPage>
  )
}
