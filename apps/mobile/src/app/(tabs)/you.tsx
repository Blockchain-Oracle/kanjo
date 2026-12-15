import { NetworkSheet, CurrencySheet } from '@/ui/preferences'
/**
 * You (S02 checks 33–35), behind Kanjo's mark on every tab: the wallets on this phone, then one page of
 * settings in four groups. Android adds Tap to pay, Seed Vault and the Seeker check; iOS adds Lock
 * Screen amounts. Help holds only help: shops live in Get paid, and exports in Activity. Every change
 * applies at once and survives a restart.
 */
import { sayProblem } from '@kanjo/api-client'
import {
  COINGECKO_CREDIT_URL,
  GECKOTERMINAL_CREDIT_URL,
  CURRENCY_FLAG,
  isTestWallet,
  shortAddress,
} from '@kanjo/domain'
import type { FlagCode } from '@kanjo/tokens'
import { settings, useWidgetSettings } from '@/widgets/snapshot'
import { router, useLocalSearchParams } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { useEffect, useState, type ReactNode } from 'react'
import { Alert, Image, Platform, View, Pressable, useWindowDimensions, useColorScheme } from 'react-native'

import { usePush } from '@/lib/notifications'
import { useAlertWallet } from '@/lib/alerts'
import { HELP_CENTER_URL } from '@/lib/config'
import { resolveTheme, setPrefs, useActiveWallet, usePrefs, type ThemePref } from '@/lib/prefs'
import { useView } from '@/lib/view'
import { Flag, Icon, SolanaMark, type IconName } from '@/ui/marks'
import { Avatar, Chip, TextButton, CopyButton, CreditLink, Credits, Problem, Row, RowIcon, Switch } from '@/ui/parts'
import { Screen } from '@/ui/screen'
import { Sheet, SheetRadioRow } from '@/ui/sheet'
import { T } from '@/ui/text'
import { WalletsSheet } from '@/ui/wallets-sheet'
import { disconnectWallet } from '@/wallets/disconnect'
import { platformWallets } from '@/wallets/platform'

type YouSheet = 'network' | 'currency' | 'theme' | 'wallets' | 'notifications' | 'sources'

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
  const size = useWindowDimensions().width < 360 ? 34 : 40
  const view = useView()
  const prefs = usePrefs()
  const wallet = useActiveWallet()
  const widget = useWidgetSettings()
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

  const test = isTestWallet(wallet)
  return (
    <Screen kind="pushed" fixedBar title="" back={() => router.navigate('/')}>
      <View style={{ gap: 18 }}>
        <T role="titleLg" accessibilityRole="header">
          You
        </T>
        {wallet ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 }}>
            <Avatar size={size} address={wallet.address} />
            <View style={{ flex: 1, gap: 2 }}>
              <T role="rowTitle">{wallet.name || 'Personal'}</T>
              <CopyButton key={wallet.address} text={wallet.address} caption={shortAddress(wallet.address)} />
            </View>
            <Pressable accessibilityRole="button" onPress={() => setSheet('wallets')} hitSlop={10}>
              <Value next>Wallets</Value>
            </Pressable>
          </View>
        ) : (
          <Row
            title="Connect wallet"
            sub="Use a wallet, create one or try a test wallet"
            glyph="wallet"
            href="/connect"
          />
        )}
        <Group title="Money">
          <Row
            dense
            lead={<Flag size={size} code={CURRENCY_FLAG[view.currency] as FlagCode} />}
            title="Currency"
            end={<Value next>{view.currency}</Value>}
            onPress={() => setSheet('currency')}
          />
          <Row
            dense
            lead={<SolanaMark size={size} />}
            title="Network"
            end={<Value next>{test ? 'Test money' : view.cluster === 'mainnet' ? 'Mainnet' : 'Devnet'}</Value>}
            onPress={() => setSheet('network')}
          />
          <Row
            dense
            glyph="eye-slash"
            title="Hide balances"
            end={<Switch on={prefs.hidden} label="Hide balances" onChange={(hidden) => setPrefs({ hidden })} />}
          />
          <Row
            dense
            glyph="credit-card"
            title="Kanjo debit card"
            end={
              <T role="rowTitle" tone="fg3">
                Coming soon
              </T>
            }
          />
        </Group>
        <Group title="Alerts">
          <Row dense glyph="bell" title="Price alerts" href="/alerts" />
          <Row dense glyph="device-mobile" title="Notifications" onPress={() => setSheet('notifications')} />
        </Group>
        <Group title="This phone">
          <Row
            dense
            glyph="moon"
            title="Theme"
            end={<Value next>{THEME_NAMES[prefs.theme]}</Value>}
            onPress={() => setSheet('theme')}
          />
          <Row dense glyph="house" title="Widgets" href="/widget" />
          {android ? (
            <Row
              dense
              glyph="hand-coins"
              title="Show bills by tap"
              end={<Switch on={prefs.tapToPay} label="Tap to pay" onChange={(tapToPay) => setPrefs({ tapToPay })} />}
            />
          ) : (
            <Row
              dense
              glyph="lock-simple"
              title="Lock Screen amounts"
              end={
                <Switch
                  label="Show amounts on Lock Screen"
                  disabled={prefs.hidden}
                  on={widget.lockValue && !prefs.hidden}
                  onChange={(lockValue) => settings.set((v) => ({ ...v, lockValue }))}
                />
              }
            />
          )}
          {android && wallet ? <Row dense glyph="device-mobile" title="Seeker check" href="/seeker" /> : null}
          {android && seedVault ? (
            <Row
              dense
              glyph="fingerprint"
              title="Seed Vault"
              sub="Approve with the phone's secure key"
              end={<Chip>Seeker</Chip>}
            />
          ) : null}
        </Group>
        <Group title="Help">
          <Row dense glyph="question" title="Help center" onPress={openHelpCenter} />
          <Row dense glyph="receipt" title="How Kanjo works" href="/welcome" />
          <Row dense glyph="info" title="Data sources" onPress={() => setSheet('sources')} />
        </Group>
        {wallet ? (
          <TextButton style={{ alignSelf: 'center' }} onPress={() => void disconnect()}>
            Disconnect
          </TextButton>
        ) : null}
        {problem ? <Problem>{problem}</Problem> : null}
      </View>
      <Sheet title="Notifications" open={sheet === 'notifications'} onClose={close}>
        <NoticeSetting topic="payments" />
        <NoticeSetting topic="digest" />
      </Sheet>
      <Sheet title="Data sources" open={sheet === 'sources'} onClose={close}>
        <Row
          lead={<Image source={require('@kanjo/tokens/coingecko.png')} style={{ width: 40, height: 40 }} />}
          title="CoinGecko"
          sub="Prices and markets. Token checks come from GeckoTerminal, and balances from Solana."
          subLines={3}
        />
        <Credits>
          <T role="credit">
            Price data provided by <CreditLink url={COINGECKO_CREDIT_URL}>CoinGecko</CreditLink> · On-chain data provided by{' '}
            <CreditLink url={GECKOTERMINAL_CREDIT_URL}>GeckoTerminal</CreditLink>
          </T>
        </Credits>
      </Sheet>
      <NetworkSheet open={sheet === 'network'} onClose={close} />
      <CurrencySheet open={sheet === 'currency'} onClose={close} />
      <ThemeSheet open={sheet === 'theme'} onClose={close} />
      <WalletsSheet open={sheet === 'wallets'} onClose={close} />
    </Screen>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 2 }}>
      <T role="rowSub" accessibilityRole="header">
        {title}
      </T>
      {children}
    </View>
  )
}

function Value({ children, next = false }: { children: string; next?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <T role="rowTitle">{children}</T>
      {next && <Icon name="caret-right" size={18} />}
    </View>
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
