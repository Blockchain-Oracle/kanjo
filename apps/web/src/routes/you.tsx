/**
 * You (S02 checks 33–35): network, display currency, theme, hidden balances and the wallets in this
 * browser. Every change applies at once and survives a reload.
 */
import { sayProblem } from '@kanjo/api-client'
import {
  COINGECKO_CREDIT_URL,
  DISPLAY_CURRENCIES,
  GECKOTERMINAL_CREDIT_URL,
  currencyName,
  shortAddress,
  type ClusterId,
} from '@kanjo/domain'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { lazy, Suspense, useState } from 'react'

import { resolveTheme, setPrefs, useActiveWallet, usePrefs, type ThemePref } from '@/lib/prefs'
import { useSheet } from '@/lib/sheet'
import { useView } from '@/lib/view'
import { disconnectWallet } from '@/wallets/auth'
import { pendingExport } from '@/wallets/pending'
import { Flag, Icon } from '@/ui/marks'
import { Avatar, ClusterChip, CopyButton, Credits, Group, Option, Problem, Row, Switch } from '@/ui/parts'
import { Screen } from '@/ui/screen'
import { Sheet } from '@/ui/sheet'

const ExportKey = lazy(() => import('@/wallets/privy').then((module) => ({ default: module.ExportKey })))

export const Route = createFileRoute('/you')({
  component: You,
})

type YouSheet = 'network' | 'currency' | 'theme' | 'wallets'

const THEME_NAMES: Record<ThemePref, string> = { system: 'System', dark: 'Dark', light: 'Light' }

function You() {
  const view = useView()
  const prefs = usePrefs()
  const wallet = useActiveWallet()
  const { sheet, open, close } = useSheet<YouSheet>()
  const navigate = useNavigate()
  const [problem, setProblem] = useState<string | null>(null)
  const [exporting, setExporting] = useState(pendingExport)
  const shownTheme = resolveTheme(prefs.theme)

  const disconnect = async () => {
    if (!wallet) return
    setProblem(null)
    try {
      await disconnectWallet(wallet.address)
      // As on the board: with no wallet left, Home's guest view; otherwise the next wallet's Home.
      void navigate({ to: '/' })
    } catch (error) {
      setProblem(`Couldn't disconnect. ${sayProblem(error, 'Try again.')}`)
    }
  }

  return (
    <Screen kind="root" tab="you" title="You" narrow onWallets={() => open('wallets')}>
      <div className="stack desk-narrow you">
        {wallet ? (
          <section className="profile">
            <Avatar address={wallet.address} />
            <div className="row-main">
              <p className="row-title">Your wallet</p>
              <p className="mono">
                {shortAddress(wallet.address)}
                <CopyButton text={wallet.address} />
              </p>
            </div>
            <ClusterChip cluster={view.cluster} />
          </section>
        ) : (
          <>
            <section className="profile">
              <span className="avatar neutral">
                <Icon name="wallet" />
              </span>
              <div className="row-main">
                <p className="row-title">No wallet connected</p>
                <p className="row-sub">Connect one to see balances and get paid.</p>
              </div>
            </section>
            <Link className="button" to="/connect">
              <Icon name="wallet" />
              Connect a wallet
            </Link>
          </>
        )}
        {problem ? <Problem>{problem}</Problem> : null}

        <Group title="Wallet">
          <Row
            glyph="globe"
            title="Network"
            sub={view.cluster === 'mainnet' ? 'Solana Mainnet · real money' : 'Solana Devnet · test funds'}
            onClick={() => open('network')}
          />
          <Row
            glyph="coins"
            title="Display currency"
            sub={`${currencyName(view.currency, view.locale)} · ${view.currency}`}
            onClick={() => open('currency')}
          />
          <Row
            glyph="circle-half"
            title="Theme"
            sub={prefs.theme === 'system' ? `System · ${THEME_NAMES[shownTheme]} now` : THEME_NAMES[prefs.theme]}
            onClick={() => open('theme')}
          />
          <Row
            glyph="eye-slash"
            title="Hide balances"
            sub="Also on widgets and notifications"
            end={<Switch on={prefs.hidden} label="Hide balances" onChange={(hidden) => setPrefs({ hidden })} />}
          />
          <Row
            glyph="wallet"
            title="Wallets"
            sub={
              prefs.wallets.length
                ? `${prefs.wallets.length} in this browser · switch or add one`
                : 'None yet · add one'
            }
            onClick={() => open('wallets')}
          />
          {wallet?.via === 'privy' ? (
            <Row
              glyph="key"
              title="Export recovery key"
              sub="Privy shows your wallet's private key"
              onClick={() => setExporting(true)}
            />
          ) : null}
        </Group>

        <Group title="Notifications">
          <Row glyph="bell" title="Price alerts" sub="None yet" link={{ to: '/alerts' }} />
          <Row
            glyph="hand-coins"
            title="Payment received"
            sub="When a request is paid"
            end={
              <Switch
                on={prefs.notifyPayments}
                label="Payment received"
                onChange={(notifyPayments) => setPrefs({ notifyPayments })}
              />
            }
          />
          <Row
            glyph="calendar-blank"
            title="Weekly digest"
            sub="Mondays"
            end={
              <Switch
                on={prefs.notifyDigest}
                label="Weekly digest"
                onChange={(notifyDigest) => setPrefs({ notifyDigest })}
              />
            }
          />
        </Group>

        <Group title="Getting paid">
          <Row glyph="tag" title="Counter tags" sub="None yet" link={{ to: '/counters' }} />
        </Group>

        <Group title="Data">
          <Row glyph="export" title="Export activity" sub="CSV of your receipts" link={{ to: '/export' }} />
          <Row
            glyph="info"
            title="Data sources"
            sub="Prices by CoinGecko. Token checks by GeckoTerminal. Balances from Solana RPC."
          />
          <Row glyph="question" title="Help" sub="How requests, routes and fees work" />
        </Group>

        {wallet ? (
          <div className="group list">
            <Row glyph="sign-out" title="Disconnect wallet" tone="fail" onClick={() => void disconnect()} />
          </div>
        ) : null}

        <Credits>
          Price data by{' '}
          <a href={COINGECKO_CREDIT_URL} target="_blank" rel="noopener">
            CoinGecko
          </a>{' '}
          · On-chain data by{' '}
          <a href={GECKOTERMINAL_CREDIT_URL} target="_blank" rel="noopener">
            GeckoTerminal
          </a>
        </Credits>
      </div>

      <NetworkSheet open={sheet === 'network'} onClose={close} cluster={view.cluster} />
      <CurrencySheet open={sheet === 'currency'} onClose={close} />
      <ThemeSheet open={sheet === 'theme'} onClose={close} />
      {exporting && wallet ? (
        <Suspense fallback={null}>
          <ExportKey
            address={wallet.address}
            onDone={(error) => {
              setExporting(false)
              if (error) setProblem(`The recovery key didn't open. ${error}`)
            }}
          />
        </Suspense>
      ) : null}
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
      <div className="stack-sm" role="radiogroup" aria-label="Network">
        <Option
          checked={cluster === 'devnet'}
          glyph="drop"
          tone="ember"
          title="Solana Devnet"
          sub="Try everything with free test funds"
          facts={['No cash value', 'Test funds in onboarding']}
          onSelect={() => choose('devnet')}
        />
        <Option
          checked={cluster === 'mainnet'}
          glyph="globe"
          title="Solana Mainnet"
          sub="Real money, real prices"
          facts={['Card top-ups', 'Trading']}
          onSelect={() => choose('mainnet')}
        />
        <p className="body-sm">
          Your address is the same on both. Balances, requests and receipts stay on the network they were made on.
        </p>
      </div>
    </Sheet>
  )
}

function CurrencySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { currency } = usePrefs()
  const view = useView()
  return (
    <Sheet open={open} onClose={onClose} title="Display currency">
      <div className="list" role="radiogroup" aria-label="Display currency">
        {DISPLAY_CURRENCIES.map((code) => (
          <button
            type="button"
            key={code}
            className="holding"
            role="radio"
            aria-checked={code === currency}
            onClick={() => {
              setPrefs({ currency: code })
              onClose()
            }}
          >
            <Flag currency={code} className="logo sm" size={32} />
            <span className="row-main">
              <span className="row-title">{currencyName(code, view.locale)}</span>
              <span className="row-sub">{code}</span>
            </span>
            <span />
            <span className="radio">
              <Icon name="check" />
            </span>
          </button>
        ))}
      </div>
      <p className="credit" style={{ marginTop: 12 }}>
        Rates by{' '}
        <a href={COINGECKO_CREDIT_URL} target="_blank" rel="noopener">
          CoinGecko
        </a>
      </p>
    </Sheet>
  )
}

/** The Theme sheet: a board extension (S02 decisions), built from the currency sheet's radio rows. */
function ThemeSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { theme } = usePrefs()
  const system = resolveTheme('system')
  const options: Array<{ value: ThemePref; glyph: 'circle-half' | 'moon' | 'sun'; sub: string }> = [
    { value: 'system', glyph: 'circle-half', sub: `Follows your device · ${THEME_NAMES[system]} now` },
    { value: 'dark', glyph: 'moon', sub: 'Always dark' },
    { value: 'light', glyph: 'sun', sub: 'Always light' },
  ]
  return (
    <Sheet open={open} onClose={onClose} title="Theme">
      <div className="list" role="radiogroup" aria-label="Theme">
        {options.map((option) => (
          <button
            type="button"
            key={option.value}
            className="holding"
            role="radio"
            aria-checked={theme === option.value}
            onClick={() => {
              setPrefs({ theme: option.value })
              onClose()
            }}
          >
            <span className="row-icon">
              <Icon name={option.glyph} />
            </span>
            <span className="row-main">
              <span className="row-title">{THEME_NAMES[option.value]}</span>
              <span className="row-sub">{option.sub}</span>
            </span>
            <span />
            <span className="radio">
              <Icon name="check" />
            </span>
          </button>
        ))}
      </div>
    </Sheet>
  )
}
