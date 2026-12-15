import { NetworkSheet, CurrencySheet } from '@/ui/preferences'
/**
 * You (S02 checks 33–35), as on web and the board's phone variants: network, display currency,
 * theme, hidden balances and the wallets on this phone. Android adds Tap to pay, Seed Vault, the
 * Seeker check and the home screen widget; iOS adds widgets and the Live Activity. Every change
 * applies at once and survives a restart.
 */
import { sayProblem } from '@kanjo/api-client'
import { COINGECKO_CREDIT_URL, GECKOTERMINAL_CREDIT_URL, currencyName, shortAddress } from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { useEffect, useState } from 'react'
import { Alert, Platform, View, useColorScheme } from 'react-native'

import { usePush } from '@/lib/notifications'
import { useAlertWallet } from '@/lib/alerts'
import { queries } from '@/lib/api'
import { HELP_CENTER_URL } from '@/lib/config'
import { resolveTheme, setPrefs, useActiveWallet, usePrefs, type ThemePref } from '@/lib/prefs'
import { useEmber } from '@/lib/theme'
import { useView } from '@/lib/view'
import type { IconName } from '@/ui/marks'
import {
  Avatar,
  Button,
  Chip,
  ClusterChip,
  CopyButton,
  CreditLink,
  Credits,
  Group,
  Problem,
  Row,
  RowIcon,
  Switch,
} from '@/ui/parts'
import { Screen } from '@/ui/screen'
import { Sheet, SheetRadioRow } from '@/ui/sheet'
import { T } from '@/ui/text'
import { WalletsSheet } from '@/ui/wallets-sheet'
import { disconnectWallet } from '@/wallets/disconnect'
import { platformWallets } from '@/wallets/platform'

type YouSheet = 'network' | 'currency' | 'theme' | 'wallets'

const THEME_NAMES: Record<ThemePref, string> = { system: 'System', dark: 'Dark', light: 'Light' }
const android = Platform.OS === 'android'

async function openHelpCenter() {
  try {
    await WebBrowser.openBrowserAsync(HELP_CENTER_URL, {
      presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
    })
  } catch {
    Alert.alert('Couldn’t open the Help center', `Open ${HELP_CENTER_URL} in your browser.`)
  }
}

export default function You() {
  const p = useEmber()
  const view = useView()
  const prefs = usePrefs()
  const wallet = useActiveWallet()
  const system = useColorScheme()
  // `?sheet=network` opens a sheet on arrival (Add money's "Switch to Mainnet").
  const asked = useLocalSearchParams<{ sheet?: YouSheet }>().sheet
  const [sheet, setSheet] = useState<YouSheet | null>(asked ?? null)
  // A new ask while You stays mounted (a tab keeps its screen) opens its sheet too.
  const [seen, setSeen] = useState(asked)
  if (asked !== seen) {
    setSeen(asked)
    if (asked) setSheet(asked)
  }
  const [problem, setProblem] = useState<string | null>(null)
  const close = () => setSheet(null)
  const shownTheme = resolveTheme(prefs.theme, system)
  const [seedVault, setSeedVault] = useState(false)
  useEffect(() => {
    let live = true
    void platformWallets.available().then((list) => {
      if (live) setSeedVault(list.some((method) => method.id === 'seed-vault'))
    })
    return () => {
      live = false
    }
  }, [])
  // The Seeker check reads Solana Mainnet whatever the cluster: the token lives there.
  const seeker = useQuery({ ...queries.seeker(wallet?.address ?? ''), enabled: android && Boolean(wallet) })

  const disconnect = async () => {
    if (!wallet) return
    setProblem(null)
    try {
      await disconnectWallet(wallet.address)
      // As on the board: with no wallet left, Home's guest view; otherwise the next wallet's Home.
      router.dismissTo('/')
    } catch (error) {
      setProblem(`Couldn't disconnect. ${sayProblem(error, 'Try again.')}`)
    }
  }

  return (
    <Screen
      kind="pushed"
      title="You"
      back={() => router.navigate('/')}
      actions={<ClusterChip cluster={view.cluster} short />}
    >
      <View style={{ gap: 16 }}>
        {wallet ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Avatar address={wallet.address} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T role="rowTitle" onPress={() => setSheet('wallets')}>
                {wallet.name || 'Your wallet'} ⌄
              </T>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <T role="mono" numberOfLines={1} style={{ color: p.fg2, flexShrink: 1 }}>
                  {shortAddress(wallet.address)}
                </T>
                <CopyButton text={wallet.address} />
              </View>
            </View>
          </View>
        ) : (
          <View style={{ gap: 16 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Avatar address={null} neutral />
              <View style={{ flex: 1 }}>
                <T role="rowTitle">No wallet connected</T>
                <T role="rowSub">Connect one to see balances and get paid.</T>
              </View>
            </View>
            <Button glyph="wallet" href="/connect">
              Connect a wallet
            </Button>
          </View>
        )}
        {problem ? <Problem>{problem}</Problem> : null}

        <Group title="Wallet">
          <Row
            glyph="globe"
            title="Network"
            sub={view.cluster === 'mainnet' ? 'Solana\u00a0Mainnet · real money' : 'Solana\u00a0Devnet · test funds'}
            onPress={() => setSheet('network')}
          />
          <Row
            glyph="coins"
            title="Currency"
            sub={`${currencyName(view.currency, view.locale)} · ${view.currency}`}
            onPress={() => setSheet('currency')}
          />
          <Row
            glyph="circle-half"
            title="Theme"
            sub={prefs.theme === 'system' ? `System · ${THEME_NAMES[shownTheme]} now` : THEME_NAMES[prefs.theme]}
            onPress={() => setSheet('theme')}
          />
          <Row
            glyph="eye-slash"
            title="Hide balances"
            sub="Also on widgets and notifications"
            subLines={2}
            end={<Switch on={prefs.hidden} label="Hide balances" onChange={(hidden) => setPrefs({ hidden })} />}
          />
          <Row
            glyph="wallet"
            title="Wallets"
            sub={
              prefs.wallets.length ? `${prefs.wallets.length} on this device · switch or add one` : 'None yet · add one'
            }
            subLines={2}
            onPress={() => setSheet('wallets')}
          />
        </Group>

        <Group title="Cards">
          <Row glyph="credit-card" title="Kanjo debit card" sub="Coming soon · Not yet available to order" />
        </Group>

        <Group title="Notifications">
          <Row glyph="bell" title="Alerts" sub="Market moves and loan health" href="/alerts" />
          <NoticeSetting topic="payments" />
          <NoticeSetting topic="digest" />
        </Group>

        <Group title="Getting paid">
          <Row glyph="tag" title="Shop counters" sub="Reusable QR codes and charge history" href="/counters" />
          {android ? (
            <>
              <Row
                glyph="contactless-payment"
                title="Tap to pay"
                sub="Open new requests in Tap mode on this phone"
                subLines={2}
                end={<Switch on={prefs.tapToPay} label="Tap to pay" onChange={(tapToPay) => setPrefs({ tapToPay })} />}
              />
              {/* Only where Seeker Connect reaches the Seeker's wallet, as on connect (check 19). */}
              {seedVault ? (
                <Row
                  glyph="fingerprint"
                  title="Seed Vault"
                  sub="On Seeker, approve with the phone's secure key"
                  subLines={2}
                  end={<Chip>Seeker</Chip>}
                />
              ) : null}
              {wallet ? (
                <Row
                  glyph="seal-check"
                  title="Seeker"
                  sub={
                    seeker.isError
                      ? "Couldn't check Solana\u00a0Mainnet"
                      : !seeker.data
                        ? 'Checking Solana\u00a0Mainnet'
                        : seeker.data.value.holds
                          ? 'Fees on us'
                          : 'No Genesis Token on this wallet'
                  }
                  href="/seeker"
                />
              ) : null}
              <Row glyph="squares-four" title="Home screen widget" sub="Balance and quick actions" href="/widget" />
            </>
          ) : (
            <Row
              glyph="squares-four"
              title="Widgets and Live Activity"
              sub="Balance, and a waiting request on the Lock Screen"
              subLines={2}
              href="/widget"
            />
          )}
        </Group>

        <Group title="Data and help">
          <Row glyph="receipt" title="Guide" sub="How Kanjo works" href="/welcome" />
          <Row glyph="export" title="Export activity" sub="CSV of your receipts" href="/export" />
          <Row
            glyph="info"
            title="Data sources"
            sub="Prices by CoinGecko. Token checks by GeckoTerminal. Balances from Solana RPC."
            subLines={3}
          />
          <Row
            glyph="question"
            title="Help center"
            sub="Wallet setup, payments and markets"
            subLines={2}
            onPress={openHelpCenter}
          />
        </Group>

        {wallet ? (
          <Group>
            <Row glyph="sign-out" title="Disconnect wallet" tone="fail" onPress={() => void disconnect()} />
          </Group>
        ) : null}

        <Credits>
          <T role="credit">
            Prices by <CreditLink url={COINGECKO_CREDIT_URL}>CoinGecko</CreditLink> · On-chain data by{' '}
            <CreditLink url={GECKOTERMINAL_CREDIT_URL}>GeckoTerminal</CreditLink>
          </T>
        </Credits>
      </View>

      <NetworkSheet open={sheet === 'network'} onClose={close} cluster={view.cluster} />
      <CurrencySheet open={sheet === 'currency'} onClose={close} />
      <ThemeSheet open={sheet === 'theme'} onClose={close} />
      <WalletsSheet open={sheet === 'wallets'} onClose={close} />
    </Screen>
  )
}

/** The Theme sheet: the approved board extension, built from the currency sheet's radio rows. */
function ThemeSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { theme } = usePrefs()
  const system = resolveTheme('system', useColorScheme())
  const options: { value: ThemePref; glyph: IconName; sub: string }[] = [
    { value: 'system', glyph: 'circle-half', sub: `Follows your phone · ${THEME_NAMES[system]} now` },
    { value: 'dark', glyph: 'moon', sub: 'Always dark' },
    { value: 'light', glyph: 'sun', sub: 'Always light' },
  ]
  return (
    <Sheet open={open} onClose={onClose} title="Theme">
      <View accessibilityRole="radiogroup" accessibilityLabel="Theme" style={{ gap: 2 }}>
        {options.map((option) => (
          <SheetRadioRow
            key={option.value}
            checked={theme === option.value}
            lead={<RowIcon glyph={option.glyph} />}
            title={THEME_NAMES[option.value]}
            sub={option.sub}
            onPress={() => {
              setPrefs({ theme: option.value })
              onClose()
            }}
          />
        ))}
      </View>
    </Sheet>
  )
}

function NoticeSetting({ topic }: { topic: 'payments' | 'digest' }) {
  const wallet = useAlertWallet(),
    push = usePush(wallet, topic)
  const { cluster } = usePrefs()
  const payment = topic === 'payments'
  const title = payment ? 'Payment received' : 'Weekly digest'
  const glyph = payment ? ('hand-coins' as const) : ('calendar-blank' as const)
  if (!wallet)
    return (
      <Row
        glyph={glyph}
        title={title}
        sub="Sign in to turn on notifications"
        href={{ pathname: '/connect', params: { then: '/you' } }}
      />
    )
  if (push.state === 'settings')
    return <Row glyph={glyph} title={title} sub="Off · Open notification settings" onPress={() => void push.toggle()} />
  const network = cluster === 'mainnet' ? 'Mainnet' : 'Devnet'
  return (
    <Row
      glyph={glyph}
      title={title}
      sub={
        push.state === 'error'
          ? 'Couldn’t confirm this setting. Tap to retry.'
          : (payment ? 'After a verified payment' : 'Mondays, from 9 am') + ' · ' + network
      }
      subLines={2}
      end={
        <Switch
          label={title}
          on={push.state === 'on'}
          disabled={push.state === 'busy'}
          onChange={() => void push.toggle()}
        />
      }
    />
  )
}
