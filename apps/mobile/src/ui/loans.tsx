import {
  useRecentLoans,
  useLoans,
  useLoanVaults,
  loanLabels,
  loanModes,
  loanTerms,
  type LoanProps,
  type StockVault,
} from '@kanjo/api-client'
import { CLUSTERS, shortAddress, percent } from '@kanjo/domain'
import { router } from 'expo-router'
import { Icon } from './marks'
import { Linking, Pressable, TextInput, useWindowDimensions, View } from 'react-native'
import { api } from '@/lib/api'
import { useView } from '@/lib/view'
import { useLoan } from '@/lib/loan'
import { useTrader } from '@/lib/trade'
import { useActiveWallet } from '@/lib/prefs'
import { useEmber } from '@/lib/theme'
import { Logo, Row, SectionLink, TextButton, Button, amountSize, SkeletonRows, ClusterChip } from './parts'
import { MainnetButton } from './preferences'
import { T, FACE } from './text'
import { Screen } from './screen'

const gap = { gap: 12 },
  row = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12 }
const borrow = (id: number) => ({ pathname: '/borrow' as const, params: { vault: String(id) } })
const loan = (vault: number, id: number) => ({
  pathname: '/loan' as const,
  params: { vault: String(vault), id: String(id) },
})
function Facts({ rows }: { rows: [string, string][] }) {
  const p = useEmber()
  return (
    <View>
      {rows.map(([k, v]) => (
        <View key={k} style={{ ...row, borderBottomWidth: 1, borderColor: p.line, paddingVertical: 7, minHeight: 37 }}>
          <T role="rowSub" style={{ flex: 1, color: p.fg3 }}>
            {k}
          </T>
          <T tnum role="rowTitle" style={{ flex: 1.3, textAlign: 'right' }}>
            {v}
          </T>
        </View>
      ))}
    </View>
  )
}
function Terms({ v }: { v: StockVault }) {
  const t = loanTerms(v, useView())
  return (
    <View style={gap}>
      <T role="title">Vault terms</T>
      <Facts rows={t.terms} />
      <T role="rowSub">{t.source}</T>
    </View>
  )
}
function VaultLink({ v, detail = false }: { v: StockVault; detail?: boolean }) {
  const view = useView()
  return (
    <Pressable
      accessibilityRole="button"
      style={{ ...row, minHeight: 62, paddingVertical: 7 }}
      onPress={() => router.push(borrow(v.id))}
    >
      <Logo src={v.image} symbol={v.symbol} size={40} />
      <View style={{ flex: 1, gap: 3 }}>
        <T role="rowTitle">
          {detail ? 'Borrow against ' : ''}
          {v.symbol}
        </T>
        <T role="rowSub">{loanTerms(v, view).summary}</T>
      </View>
      <Icon name="caret-right" size={16} />
    </Pressable>
  )
}
export function StockLoan({ mint }: { mint: string }) {
  const q = useLoanVaults(api),
    v = q.data?.items.find((v) => v.mint === mint)
  return v ? <VaultLink v={v} detail /> : null
}
export function LoanStrip({ home = false }: { home?: boolean }) {
  const wallet = useTrader(),
    q = useLoans(api, wallet),
    view = useView()
  if (!wallet) return null
  if (q.isLoading) return home ? null : <SkeletonRows count={2} />
  if (q.isError) return <TextButton onPress={() => void q.refetch()}>Retry loans</TextButton>
  const list = q.data?.items ?? []
  if (home && !list.length && !q.data?.incomplete) return null
  if (home)
    return (
      <View style={gap}>
        <SectionLink title="Loans" chevron={!view.hidden} onPress={() => router.push('/loan')} />
        {q.data?.incomplete && <T role="bodySm">Some vaults are unavailable. Check again for other positions.</T>}
        {list.map((l) => (
          <Row
            key={l.vaultId + '-' + l.id}
            dense
            glyph="lock-simple"
            lead={view.hidden ? undefined : <Logo src={l.vault.image} symbol={l.vault.symbol} />}
            label={
              view.hidden
                ? undefined
                : 'Manage ' +
                  l.vault.symbol +
                  ' loan ' +
                  l.id +
                  ', ' +
                  l.shown +
                  ' locked, ' +
                  l.health.debt +
                  ' USDC owed'
            }
            title={'Loan #' + l.id}
            sub={view.hidden ? 'Amounts hidden' : l.shown + ' ' + l.vault.symbol + ' locked'}
            end={
              <View style={{ alignItems: 'flex-end' }}>
                <T role="rowTitle" tnum>
                  {view.hidden ? '••••' : l.health.debt + ' USDC'}
                </T>
                {!view.hidden && <T role="rowSub">Owed</T>}
              </View>
            }
            href={loan(l.vaultId, l.id)}
          />
        ))}
      </View>
    )
  return (
    <View style={gap}>
      <T role="title">{list.length ? 'Your loans' : 'No loans'}</T>
      {q.data?.incomplete ? <T role="bodySm">Some vaults are unavailable. Check again for other positions.</T> : null}
      {list.map((l) => (
        <View key={l.vaultId + '-' + l.id} style={gap}>
          <View style={row}>
            <Logo symbol={l.vault.symbol} src={l.vault.image} size={42} />
            <View style={{ flex: 1, gap: 5 }}>
              <T role="rowTitle">
                {l.vault.symbol} · #{l.id}
              </T>
              <T role="bodySm">{view.hidden ? 'Balances hidden' : l.health.debt + ' USDC owed · ' + l.health.health}</T>
              <T role="rowSub">
                {view.hidden ? '' : l.shown + ' locked · '}
                {l.vault.stale ? 'Last known terms' : 'Jupiter Lend'}
              </T>
            </View>
          </View>
          <Button kind="secondary" href={loan(l.vaultId, l.id)}>
            Manage {l.vault.symbol} loan
          </Button>
        </View>
      ))}
    </View>
  )
}
export function Loans({
  vaultId = 0,
  positionId = 0,
  existing = false,
}: {
  vaultId?: number
  positionId?: number
  existing?: boolean
}) {
  const device = useActiveWallet()
  const list = useLoanVaults(api),
    wallet = useTrader(),
    v = list.data?.items.find((t) => t.id === vaultId)
  const view = useView(),
    devnet = view.cluster !== 'mainnet'
  const then =
    (existing ? '/loan' : '/borrow') + (vaultId ? '?vault=' + vaultId + (positionId ? '&id=' + positionId : '') : '')
  return (
    <Screen
      kind="pushed"
      title={existing ? 'Stock loans' : 'Borrow USDC'}
      back="/explore"
      actions={<ClusterChip cluster={view.cluster} short />}
    >
      <View style={{ gap: 16 }}>
        {list.isError ? (
          <Button onPress={() => void list.refetch()}>Retry vaults</Button>
        ) : list.isLoading ? (
          <SkeletonRows count={3} />
        ) : !vaultId && !positionId ? (
          <>
            <LoanStrip />
            {wallet ? <Recent wallet={wallet} /> : null}
            <T role="title">Choose collateral</T>
            <T role="bodySm">
              Borrow USDC on Mainnet. Interest varies and your collateral can be sold if its value falls.
            </T>
            {list.data?.incomplete ? <T role="bodySm">Some vaults are unavailable.</T> : null}
            {list.data?.items.map((v) => (
              <VaultLink key={v.id} v={v} />
            ))}
          </>
        ) : !v || existing !== !!positionId ? (
          <T role="bodySm">Choose a valid vault and position from Stock loans.</T>
        ) : (
          <>
            <View style={row}>
              <Logo src={v.image} symbol={v.symbol} size={42} />
              <View style={{ flex: 1 }}>
                <T role="title">
                  {v.symbol}
                  {positionId ? ' #' + positionId : ''}
                </T>
                <T role="rowSub">
                  Mainnet · Vault {v.id}
                  {wallet ? ' · ' + shortAddress(wallet) : ''}
                </T>
              </View>
            </View>
            {wallet && !devnet ? (
              <Ticket
                key={wallet + ':' + vaultId + ':' + positionId}
                wallet={wallet}
                vaultId={vaultId}
                positionId={positionId}
              />
            ) : (
              <>
                <Terms v={v} />
                {devnet ? (
                  <View style={gap}>
                    <T role="title">Stock loans use Mainnet</T>
                    <T role="bodySm">
                      You can read the terms here. Borrowing locks stock tokens as collateral. Devnet test funds stay on
                      Devnet.
                    </T>
                    <MainnetButton />
                  </View>
                ) : !wallet ? (
                  <View style={gap}>
                    <T role="title">Check your stock collateral</T>
                    <T role="bodySm">Verify a Mainnet wallet to see loans and eligible balances.</T>
                    <Button href={{ pathname: '/connect', params: { then } }}>
                      {device ? 'Verify wallet' : 'Connect wallet'}
                    </Button>
                  </View>
                ) : null}
              </>
            )}
          </>
        )}
      </View>
    </Screen>
  )
}
function Ticket(props: LoanProps) {
  const width = useWindowDimensions().width
  const p = useEmber(),
    t = useLoan(props),
    o = t.order,
    q = o?.review,
    v = t.v
  const { positionId } = props,
    { locale } = useView()
  if (t.loading) return <SkeletonRows count={3} />
  if (!positionId && !o && v && t.a?.balances.free === '0' && !t.error)
    return (
      <View style={{ gap: 16 }}>
        <T role="title">No {v.symbol} available to lock</T>
        <T role="bodySm">
          A loan locks your available {v.symbol} as collateral and sends USDC to this wallet. Stock already locked in a
          loan stays separate.
        </T>
        <Button href={{ pathname: '/trade', params: { mint: v.mint, side: 'buy' } }}>Buy {v.symbol}</Button>
        <TextButton onPress={t.retry}>Refresh holdings</TextButton>
        <Terms v={v} />
      </View>
    )
  const health = t.health
  const actions = loanModes.filter(
    (m) =>
      m === 'add' ||
      (m === 'repay' && t.a?.balances.debt !== '0') ||
      ((m === 'more' || m === 'withdraw') && t.a?.balances.supply !== '0'),
  )
  return (
    <View style={{ gap: 16 }}>
      {v ? (
        <>
          {positionId && !o && <Facts rows={t.detail} />}
          {positionId && !o ? (
            <View style={{ ...row, flexWrap: 'wrap' }}>
              {actions.map((m) => (
                <Pressable
                  key={m}
                  accessibilityRole="button"
                  accessibilityState={{ selected: t.mode === m }}
                  disabled={t.busy}
                  onPress={() => t.reset(m)}
                  style={{
                    borderRadius: 24,
                    justifyContent: 'center',
                    paddingHorizontal: 14,
                    minHeight: 48,
                    backgroundColor: t.mode === m ? p.fg : p.inset,
                  }}
                >
                  <T role="label" style={{ color: t.mode === m ? p.surface : p.fg }}>
                    {loanLabels[m]}
                  </T>
                </Pressable>
              ))}
            </View>
          ) : null}
          <View style={{ ...gap, borderRadius: 18, backgroundColor: p.inset, padding: 16 }}>
            <T role="rowTitle">{o ? loanLabels[o.status] : loanLabels[t.mode]}</T>
            {o ? (
              <T role="bodySm">
                {loanLabels[t.action]} · {v.symbol}
              </T>
            ) : (
              <>
                {!positionId ? (
                  <T role="bodySm">
                    This locks all available {v.symbol} in the selected wallet. A drop in price can liquidate
                    collateral.
                  </T>
                ) : null}
                {!t.all ? (
                  <TextInput
                    accessibilityLabel={'Amount in ' + t.unit}
                    placeholder={'0 ' + t.unit}
                    value={t.amount}
                    editable={!t.busy}
                    keyboardType="decimal-pad"
                    returnKeyType="done"
                    onChangeText={t.edit}
                    placeholderTextColor={p.fg2}
                    style={{
                      letterSpacing: 0,
                      fontFamily: FACE[500],
                      fontVariant: ['tabular-nums'],
                      fontSize: Math.min(width < 360 ? 26 : 30, amountSize(t.amount.length, width, 40)),
                      color: p.fg,
                      minHeight: 56,
                    }}
                  />
                ) : null}
                {t.isClose ? <TextButton onPress={t.toggle}>{t.all ? 'Enter an amount' : t.target}</TextButton> : null}
              </>
            )}
            {(q?.all ?? t.all) && t.action === 'repay' ? (
              <T role="bodySm">
                Jupiter Lend takes the full debt at settlement. Keep another 15 minutes of interest available. Withdraw
                your collateral separately.
              </T>
            ) : null}
            {(!positionId || o) && <Facts rows={t.detail} />}
          </View>
          {t.problem && !o ? <T role="bodySm">{t.problem}</T> : null}
          {t.after ? (
            <View style={gap}>
              <T role="rowTitle">
                {t.receipt ? 'At review · ' : ''}
                {health}
              </T>
              <View style={{ height: 10, borderRadius: 8, backgroundColor: p.inset, overflow: 'hidden' }}>
                <View
                  style={{
                    height: 10,
                    width: (Math.min(100, ((t.ratio ?? 10000) / (v.terms.liquidation * 10)) * 100) +
                      '%') as `${number}%`,
                    backgroundColor: p.ember,
                  }}
                />
                <View
                  style={{
                    position: 'absolute',
                    height: 10,
                    width: 3,
                    left: ((v.terms.limit / v.terms.liquidation) * 100 + '%') as `${number}%`,
                    backgroundColor: p.fg,
                    borderColor: p.surface,
                    borderWidth: 1,
                  }}
                />
              </View>
              <T role="bodySm">
                Limit {percent(v.terms.limit / 10, locale)} · Liquidation {percent(v.terms.liquidation / 10, locale)}
              </T>
              <Facts rows={t.estimate} />
            </View>
          ) : null}
          {positionId && !o && t.a && t.a.balances.debt !== '0' ? (
            <Button
              kind="secondary"
              href={{ pathname: '/alerts', params: { asset: v.mint, vault: String(v.id), id: String(positionId) } }}
            >
              Set loan alert
            </Button>
          ) : null}
          <Terms v={v} />
          {!o ? (
            <Button disabled={!t.canReview} busy={t.busy} onPress={() => void t.review()}>
              Review loan
            </Button>
          ) : o.status === 'quoted' ? (
            <>
              <T role="bodySm">{t.seconds ? 'Review expires in ' + t.seconds + 's' : 'Review expired'}</T>
              {t.seconds ? (
                <Button disabled={t.disabled || !!t.error} busy={t.busy} onPress={() => void t.approve(t.sign)}>
                  Approve in wallet
                </Button>
              ) : null}
            </>
          ) : null}
          {t.waiting ? (
            <T role="bodySm">
              Kanjo is checking the transaction. You can leave and return here without approving again.
            </T>
          ) : null}
          {t.receipt ? (
            <>
              <TextButton onPress={() => void Linking.openURL(CLUSTERS.mainnet.explorerTx(t.receipt!.signature))}>
                {'View on Solana ↗\uFE0E'}
              </TextButton>
              <Button href="/loan">View current loans</Button>
            </>
          ) : null}
          {o && !t.waiting ? (
            <Button kind="secondary" disabled={t.busy} onPress={t.close}>
              Back to loan
            </Button>
          ) : null}
        </>
      ) : null}
      {t.error ? <T role="bodySm">{t.error}</T> : null}
      {t.error || !o ? <TextButton onPress={t.retry}>Refresh loan</TextButton> : null}
      {!o && t.history.length ? (
        <>
          <T role="title">Loan history</T>
          {t.history.map((h) => (
            <Pressable key={h.id} accessibilityRole="button" style={{ minHeight: 52 }} onPress={h.open}>
              <T role="bodySm">{h.title}</T>
              <T role="rowSub">{h.time}</T>
            </Pressable>
          ))}
        </>
      ) : null}
    </View>
  )
}

function Recent({ wallet }: { wallet: string }) {
  const h = useRecentLoans(api, wallet, useView())
  if (h.error) return <TextButton onPress={h.retry}>Retry loan history</TextButton>
  if (!h.items.length) return null
  return (
    <View style={gap}>
      <T role="title">Recent loan actions</T>
      {h.items.map((i) => (
        <View style={{ gap: 6 }} key={i.id}>
          <T role="rowTitle">{i.title}</T>
          <T role="rowSub">{i.line}</T>
          {i.moves ? <T role="bodySm">{i.moves}</T> : null}
          {i.waiting ? (
            <Button kind="secondary" href={i.position ? loan(i.vault, i.position) : borrow(i.vault)}>
              Check status
            </Button>
          ) : null}
          {i.signature ? (
            <TextButton onPress={() => void Linking.openURL(CLUSTERS.mainnet.explorerTx(i.signature!))}>
              {'View on Solana ↗\uFE0E'}
            </TextButton>
          ) : null}
        </View>
      ))}
    </View>
  )
}
