/**
 * You (S02 checks 33–35), as on web and the board's phone variants: network, display currency,
 * theme, hidden balances and the wallets on this phone. Android adds Tap to pay, Seed Vault, the
 * Seeker check and the home screen widget; iOS adds widgets and the Live Activity. Every change
 * applies at once and survives a restart.
 */
import { sayProblem } from '@kanjo/api-client'
import {
  COINGECKO_CREDIT_URL,
  CURRENCY_FLAG,
  DISPLAY_CURRENCIES,
  GECKOTERMINAL_CREDIT_URL,
  currencyName,
  shortAddress,
  type ClusterId,
} from '@kanjo/domain'
import type { FlagCode } from '@kanjo/tokens'
import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { Platform, View, useColorScheme } from 'react-native'

import { queries } from '@/lib/api'
import { resolveTheme, setPrefs, useActiveWallet, usePrefs, type ThemePref } from '@/lib/prefs'
import { useEmber } from '@/lib/theme'
import { useView } from '@/lib/view'
import { Flag, type IconName } from '@/ui/marks'
import {
  Avatar,
  Button,
  Chip,
  ClusterChip,
  CopyButton,
  CreditLink,
  Credits,
  Group,
  Option,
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
    <Screen kind="root" title="You" withNav>
      <View style={{ gap: 24 }}>
        {wallet ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Avatar address={wallet.address} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T role="rowTitle">Your wallet</T>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <T role="mono" style={{ color: p.fg2 }}>
                  {shortAddress(wallet.address)}
                </T>
                <CopyButton text={wallet.address} />
              </View>
            </View>
            <ClusterChip cluster={view.cluster} />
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
            title="Display currency"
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

        <Group title="Notifications">
          <Row glyph="bell" title="Price alerts" sub="None yet" href="/alerts" />
          <Row
            glyph="hand-coins"
            title="Payment received"
            // Push lands in S09: until then the switch is off and says so, never on with nothing behind it.
            sub="When a request is paid. Arrives in a later build"
            subLines={2}
            end={<Switch on={false} disabled label="Payment received" onChange={() => undefined} />}
          />
          <Row
            glyph="calendar-blank"
            title="Weekly digest"
            sub="Mondays. Arrives in a later build"
            subLines={2}
            end={<Switch on={false} disabled label="Weekly digest" onChange={() => undefined} />}
          />
        </Group>

        <Group title="Getting paid">
          <Row glyph="tag" title="Counter tags" sub="None yet" href="/counters" />
          {android ? (
            <>
              <Row
                glyph="contactless-payment"
                title="Tap to pay"
                // NFC lands in S05: off until then, and the row says so.
                sub="Present a request by NFC. Arrives in a later build"
                subLines={2}
                end={<Switch on={false} disabled label="Tap to pay" onChange={() => undefined} />}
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

        <Group title="Data">
          <Row glyph="export" title="Export activity" sub="CSV of your receipts" href="/export" />
          <Row
            glyph="info"
            title="Data sources"
            sub="Prices by CoinGecko. Token checks by GeckoTerminal. Balances from Solana RPC."
            subLines={3}
          />
          <Row glyph="question" title="Help" sub="How requests, routes and fees work" subLines={2} />
        </Group>

        {wallet ? (
          <Group>
            <Row glyph="sign-out" title="Disconnect wallet" tone="fail" onPress={() => void disconnect()} />
          </Group>
        ) : null}

        <Credits>
          <T role="credit">
            Price data by <CreditLink url={COINGECKO_CREDIT_URL}>CoinGecko</CreditLink> · On-chain data by{' '}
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

function NetworkSheet({ open, onClose, cluster }: { open: boolean; onClose: () => void; cluster: ClusterId }) {
  const choose = (next: ClusterId) => {
    setPrefs({ cluster: next })
    onClose()
  }
  return (
    <Sheet open={open} onClose={onClose} title="Network">
      <View style={{ gap: 12 }} accessibilityRole="radiogroup" accessibilityLabel="Network">
        <Option
          checked={cluster === 'devnet'}
          glyph="drop"
          tone="ember"
          title="Solana&nbsp;Devnet"
          sub="Try payments with free test tokens"
          facts={['No cash value', 'Test funds in onboarding']}
          onSelect={() => choose('devnet')}
        />
        <Option
          checked={cluster === 'mainnet'}
          glyph="globe"
          title="Solana&nbsp;Mainnet"
          sub="Real money, real prices"
          facts={['Card top-ups', 'Trading']}
          onSelect={() => choose('mainnet')}
        />
        <T role="bodySm">
          Your address is the same on both. Balances, requests and receipts stay on the network they were made on.
        </T>
      </View>
    </Sheet>
  )
}

function CurrencySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { currency } = usePrefs()
  const view = useView()
  return (
    <Sheet open={open} onClose={onClose} title="Display currency">
      <View accessibilityRole="radiogroup" accessibilityLabel="Display currency" style={{ gap: 2 }}>
        {DISPLAY_CURRENCIES.map((code) => (
          <SheetRadioRow
            key={code}
            checked={code === currency}
            lead={<Flag code={CURRENCY_FLAG[code] as FlagCode} size={32} />}
            title={currencyName(code, view.locale)}
            sub={code}
            onPress={() => {
              setPrefs({ currency: code })
              onClose()
            }}
          />
        ))}
      </View>
      <T role="credit" style={{ marginTop: 12 }}>
        Rates by <CreditLink url={COINGECKO_CREDIT_URL}>CoinGecko</CreditLink>
      </T>
    </Sheet>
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
