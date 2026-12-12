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
  estimatedPaymentCost,
  TEST_FUND_MINTS,
  formatUnits,
  fundingGuide,
  tokenAmount,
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
import { useNow, useView, useOnline } from '@/lib/view'
import { Icon } from '@/ui/marks'
import { Button, ClusterChip, Credits, Logo, Label, Problem, RpcCredit, go } from '@/ui/parts'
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
  const funding = useQuery(queries.devnetFunding())
  const need = estimatedPaymentCost(funding.isError ? undefined : funding.data?.rentLamports)
  const holdings = useQuery({
    ...queries.holdings('devnet', address),
    // Checks every few seconds until the wallet can pay, and again on return from a faucet.
    refetchInterval: (query) => {
      const list = query.state.data?.value.holdings
      const lines = testFundLines(list, list, need)
      return !query.state.data?.stale && !query.state.error && fundsReady(lines.sol, lines.usdc) ? 30_000 : TEST_FUNDS_POLL_MS
    },
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  })
  const online = useOnline()
  const checked = !!holdings.data && !holdings.data.stale && !holdings.isError && online && holdings.isFetchedAfterMount
  const latest = checked ? holdings.data?.value.holdings : undefined
  const [first, setFirst] = useState<typeof latest>()
  if (latest && !first) setFirst(latest)
  const lines = testFundLines(latest, first ?? latest, need)
  const checking = holdings.isFetching
  const guide = fundingGuide(lines, checked, checking)
  const { next, done } = guide
  const canFund = (checked && lines.sol.state !== 'unknown-cost') || (checked && !guide.usdc)
  const rate = useQuery(queries.rates())
  const logo = (which: TestFund) =>
    latest?.find((item) => item.mint === TEST_FUND_MINTS[which])?.image ??
    rate.data?.value.coins[which === 'sol' ? 'solana' : 'usd-coin']?.image
  const amount = (which: TestFund) =>
    checked ? tokenAmount(formatUnits(lines[which].held, which === 'sol' ? 9 : 6), view.locale, { max: which === 'sol' ? 9 : 6 }) : '—'
  const sub = (which: TestFund) =>
    checked
      ? fundSub(which, lines[which], view.locale, (asked[which] ?? Infinity) < holdings.dataUpdatedAt, need)
      : checking
        ? 'Checking balance…'
        : 'Unavailable'
  const [issue, setIssue] = useState('')
  const note = (which: TestFund) => setAsked((was) => ({ ...was, [which]: Date.now() }))
  const actionText = (which: TestFund) => (which === 'usdc' ? 'Copy address and open Circle' : 'Copy address and open Solana')

  const copy = async () => {
    try {
      await Clipboard.setStringAsync(address)
      setCopied(true)
      setIssue('')
      return true
    } catch {
      setIssue('Copy the wallet address below before opening the faucet.')
      return false
    }
  }
  const open = async (which: TestFund) => {
    if (!issue && !(await copy())) return
    note(which)
    try {
      await WebBrowser.openBrowserAsync(FAUCETS[which], { presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET })
    } catch {
      setIssue('Could not open the faucet. Try again.')
    }
    void holdings.refetch()
  }
  const row = { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' } as const
  return (
    <Screen
      kind="pushed"
      title="Test funds"
      parent="Back"
      actions={<ClusterChip cluster="devnet" short />}
      dock={
        <>
          {done ? (
            then ? (
              <Button onPress={() => router.dismissTo(then as Href)}>Continue</Button>
            ) : (
              <Button href="/">Go to Home</Button>
            )
          ) : canFund ? (
            <Button glyph="arrow-square-out" onPress={() => void open(next)}>
              {actionText(next)}
            </Button>
          ) : null}
          {canFund && !guide.usdc && !guide.sol && lines.sol.state !== 'unknown-cost' ? (
            <Button kind="secondary" onPress={() => void open('sol')}>
              Get SOL for fees
            </Button>
          ) : null}
          {!done ? (
            <Button
              kind="secondary"
              busy={checking}
              disabled={checking || !online}
              onPress={() => {
                void holdings.refetch()
                void funding.refetch()
              }}
            >
              {checking ? 'Checking…' : 'Check again'}
            </Button>
          ) : null}
        </>
      }
    >
      <View style={{ gap: 12 }}>
        <T role="titleLg">{guide.title}</T>
        <T role="bodySm">{guide.help} Devnet tokens have no cash value.</T>
        <View style={{ backgroundColor: p.raised, padding: 16, borderRadius: 22, gap: 8, borderWidth: 1, borderColor: p.line }}>
          <View style={row}>
            <Logo src={logo('usdc')} symbol="USDC" size={32} />
            <T role="buttonSm">Test USDC</T>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={copied ? 'Address copied' : 'Copy wallet address'}
              onPress={() => void copy()}
              style={{ ...row, minHeight: 48, marginLeft: 'auto' }}
            >
              <T role="monoSm">{shortAddress(address)}</T>
              <Icon name={copied ? 'check' : 'copy'} size={18} />
            </Pressable>
          </View>
          <T accessibilityLiveRegion="polite" role="titleLg">
            {amount('usdc')} <T role="body">USDC</T>
          </T>
          <T role="rowSub" tone="fg2">
            {sub('usdc')}
          </T>
          <View style={{ ...row, borderTopWidth: 1, borderColor: p.line, paddingTop: 14, marginTop: 6 }}>
            <Logo src={logo('sol')} symbol="SOL" size={26} />
            <T role="bodySm">Devnet SOL</T>
            <T role="buttonSm" style={{ marginLeft: 'auto' }}>
              {amount('sol')} SOL
            </T>
          </View>
          <T role="rowSub" tone="fg2">
            {sub('sol')}
          </T>
        </View>
        {issue ? (
          <>
            <T role="bodySm" accessibilityRole="alert">
              {issue}
            </T>
            <T role="mono" selectable>
              {address}
            </T>
          </>
        ) : null}
        <Credits>
          <RpcCredit cluster="devnet" at={holdings.data?.fetchedAt} locale={view.locale} />
        </Credits>
        {canFund && !done ? (
          <>
            <T role="title">{next === 'usdc' ? 'On Circle’s faucet' : 'On Solana’s faucet'}</T>
            <T role="bodySm">
              Select Solana Devnet, paste your address and request {next === 'usdc' ? 'test USDC' : 'Devnet SOL'}. Come back here to check
              the balance.
            </T>
          </>
        ) : null}
      </View>
    </Screen>
  )
}
