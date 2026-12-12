/**
 * Test funds (S02 check 27), as on web and the board: free Devnet SOL and test USDC from the faucets,
 * while this screen reads the wallet's real Devnet holdings every few seconds and says what each read
 * shows.
 *
 * Plan §11.1: on Mainnet the network comes first, before any wallet prompt or balance read; staying
 * on Mainnet returns to the task the person came from. An amount already in the wallet is
 * "available"; "arrived" only after a read holds more than the first one. When it is done, the task
 * that sent the person here (`then`) resumes, otherwise Home.
 */
import {
  FAUCETS,
  TEST_FUNDS_POLL_MS,
  fundSub,
  fundsReady,
  isInternalPath,
  shortAddress,
  testFundLines,
  withThen,
  type TestFund,
} from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'
import * as Clipboard from 'expo-clipboard'
import { Redirect, router, useLocalSearchParams, type Href } from 'expo-router'
import { useState } from 'react'
import * as WebBrowser from 'expo-web-browser'
import { Pressable, View } from 'react-native'

import { queries } from '@/lib/api'
import { setPrefs, useActiveWallet, usePrefs } from '@/lib/prefs'
import { useEmber } from '@/lib/theme'
import { useNow, useView } from '@/lib/view'
import { Icon } from '@/ui/marks'
import { Button, ClusterChip, Credits, KeepCase, Label, Problem, RpcCredit, Step, go } from '@/ui/parts'
import { Screen } from '@/ui/screen'
import { T } from '@/ui/text'

export default function TestFunds() {
  const params = useLocalSearchParams<{ then?: string }>()
  const then = isInternalPath(params.then) ? params.then : undefined
  const { cluster } = usePrefs()
  const wallet = useActiveWallet()
  // A wallet is asked for only on Devnet; on Mainnet the screen asks about the network first.
  if (cluster === 'mainnet') return <OnMainnet />
  if (!wallet) return <Redirect href={`/connect?then=${encodeURIComponent(withThen('/test-funds', then))}` as Href} />
  // A new wallet starts a new watch: its first read is its own baseline.
  return <Funds key={wallet.address} address={wallet.address} then={then} />
}

/** The board's wrong-network notice (scan `wrongnet`) in Test funds' words. */
function OnMainnet() {
  // Staying returns to the task the person came from; opened directly, Home.
  const stay = () => (router.canGoBack() ? router.back() : go('/'))
  return (
    <Screen
      kind="pushed"
      title="Test funds"
      parent="Back"
      dock={
        <View style={{ gap: 8 }}>
          <Button onPress={() => setPrefs({ cluster: 'devnet' })}>Switch to Devnet</Button>
          <Button kind="secondary" onPress={stay}>
            Stay on Mainnet
          </Button>
        </View>
      }
    >
      <View style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Label>Test funds</Label>
          <ClusterChip cluster="devnet" />
        </View>
        <T role="bodySm">Devnet tokens are free and have no cash value.</T>
        <Problem glyph="warning-circle">
          {
            "Test funds are on Solana\u00a0Devnet. You're on Solana\u00a0Mainnet, so they can't land here. Switching changes the network only; your wallet and Mainnet stay as they are."
          }
        </Problem>
      </View>
    </Screen>
  )
}

function Funds({ address, then }: { address: string; then: string | undefined }) {
  const p = useEmber()
  const view = useView()
  useNow(5_000)
  const [copied, setCopied] = useState(false)
  // When each faucet was opened: a read after that which still finds nothing says "Not here yet".
  const [asked, setAsked] = useState<Partial<Record<TestFund, number>>>({})
  const holdings = useQuery({
    ...queries.holdings('devnet', address),
    // Checks every few seconds until the wallet can pay, and again on return from a faucet.
    refetchInterval: (query) => {
      const list = query.state.data?.value.holdings
      const lines = testFundLines(list, list)
      return fundsReady(lines.sol, lines.usdc) ? false : TEST_FUNDS_POLL_MS
    },
    refetchOnWindowFocus: 'always',
  })
  // The first read this screen made is the baseline: what was already there is available, not arrived.
  const latest = holdings.data?.value.holdings
  const [first, setFirst] = useState<typeof latest>(undefined)
  if (latest && !first) setFirst(latest)

  const lines = testFundLines(latest, first ?? latest)
  const done = fundsReady(lines.sol, lines.usdc)
  const checked = holdings.data != null
  const checking = holdings.isFetching
  const notYet = (which: TestFund) => (asked[which] ?? Infinity) < holdings.dataUpdatedAt
  const solEnough = lines.sol.state === 'available' || lines.sol.state === 'arrived'
  const usdcHere = lines.usdc.state !== 'none'

  // Check 27: the faucet opens in Custom Tabs (Android) or a Safari view (iOS), over Kanjo. iOS keeps
  // Kanjo active underneath, so the read on return comes from the browser closing, not from focus.
  const open = async (which: TestFund, href: string) => {
    setAsked((was) => ({ ...was, [which]: Date.now() }))
    await WebBrowser.openBrowserAsync(href, {
      presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
    }).catch(() => null)
    void holdings.refetch()
  }

  const faucet = (which: TestFund, href: string, text: string) => (
    <Button
      kind="tonal"
      small
      onInset
      trailing="arrow-square-out"
      style={{ alignSelf: 'stretch' }}
      onPress={() => void open(which, href)}
      label={`${text}, opens the faucet`}
    >
      {text}
    </Button>
  )

  return (
    <Screen
      kind="pushed"
      title="Test funds"
      parent="Back"
      glow={done ? 'soft' : 'none'}
      dock={
        done ? (
          // The task that sent the person here, or Home: one honest next step.
          then ? (
            <Button onPress={() => router.dismissTo(then as Href)}>Continue</Button>
          ) : (
            <Button href="/">Go to Home</Button>
          )
        ) : (
          <Button kind="secondary" busy={checking} disabled={checking} onPress={() => void holdings.refetch()}>
            {checking ? 'Checking Solana\u00a0Devnet' : 'Check again'}
          </Button>
        )
      }
    >
      <View style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Label>
            For <KeepCase>{shortAddress(address)}</KeepCase>
          </Label>
          <ClusterChip cluster="devnet" />
        </View>
        <T role="bodySm">Devnet tokens are free and have no cash value.</T>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copied ? 'Copied' : 'Copy address'}
          onPress={() => void Clipboard.setStringAsync(address).then(() => setCopied(true))}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            minHeight: 56,
            paddingHorizontal: 16,
            borderRadius: 18,
            backgroundColor: p.inset,
          }}
        >
          <T role="mono" style={{ flex: 1, color: p.fg2, fontSize: 14 }}>
            {shortAddress(address)}
          </T>
          <Icon name={copied ? 'check' : 'copy'} color={p.fg2} />
        </Pressable>
        <View style={{ gap: 2 }}>
          <Step
            n={1}
            state={solEnough ? 'done' : checking ? 'checking' : 'waiting'}
            title="Devnet SOL for network fees"
            sub={fundSub('sol', lines.sol, view.locale, notYet('sol'))}
            action={solEnough ? null : faucet('sol', FAUCETS.sol, 'Open faucet.solana.com')}
          />
          <Step
            n={2}
            state={usdcHere ? 'done' : solEnough ? (checking ? 'checking' : 'waiting') : 'todo'}
            title="Test USDC to pay requests"
            sub={fundSub('usdc', lines.usdc, view.locale, notYet('usdc'))}
            action={usdcHere ? null : faucet('usdc', FAUCETS.usdc, 'Open faucet.circle.com')}
          />
          <Step
            n={3}
            state={done ? 'done' : 'todo'}
            title={done ? 'Found on Solana\u00a0Devnet' : 'We check Solana\u00a0Devnet'}
            sub={
              done
                ? 'Test SOL and USDC available'
                : holdings.isError && !checked
                  ? "Solana\u00a0Devnet didn't answer. Checking again"
                  : checking
                    ? 'Checking every few seconds'
                    : 'Balances appear here as they land'
            }
          />
        </View>
        {/* The source shows from the first check; its time once Solana Devnet has answered. */}
        <Credits>
          <RpcCredit cluster="devnet" at={holdings.data?.fetchedAt} locale={view.locale} />
        </Credits>
      </View>
    </Screen>
  )
}
