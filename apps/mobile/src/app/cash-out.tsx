import { useCashOut } from '@kanjo/api-client'
import { quotedFiat } from '@kanjo/domain'
import { router, useLocalSearchParams } from 'expo-router'
import * as Browser from 'expo-web-browser'
import { TextInput, View, useWindowDimensions } from 'react-native'
import { api } from '@/lib/api'
import { useCashStore } from '@/lib/cash-out'
import { usePrefs, useActiveWallet } from '@/lib/prefs'
import { useSession, isSignedIn } from '@/lib/session'
import { useEmber } from '@/lib/theme'
import { useNow } from '@/lib/view'
import { MoneyCurrency } from '@/ui/preferences'
import { Sheet } from '@/ui/sheet'
import { Screen } from '@/ui/screen'
import { Button, amountSize, ClusterChip, Option, Row, TextButton } from '@/ui/parts'
import { T, FACE } from '@/ui/text'
export default function CashOut() {
  const { resume, order } = useLocalSearchParams<{ resume?: string; order?: string }>()
  const width = useWindowDimensions().width
  const { cluster, currency } = usePrefs()
  const active = useActiveWallet(),
    session = useSession(),
    now = useNow(),
    p = useEmber()
  const wallet =
    active?.cluster === cluster && isSignedIn(active.address, session) && Date.parse(session?.expiresAt ?? '') > now
      ? active.address
      : undefined
  const store = useCashStore(cluster, currency, wallet, resume)
  const f = useCashOut({
    api,
    cluster,
    wallet,
    returned: order,
    store,
    setup: () => router.push({ pathname: '/connect', params: { then: '/cash-out?resume=' + store.get().key } }),
    review: (id) => router.push({ pathname: '/r/[id]', params: { id } }),
    open: async (url) => {
      await Browser.openBrowserAsync(url, { presentationStyle: Browser.WebBrowserPresentationStyle.PAGE_SHEET })
    },
  })
  const { d, quote: q, picker, row } = f,
    terms = f.terms.data
  const spread = {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  } as const
  const panel = {
    backgroundColor: p.raised,
    padding: width < 360 ? 16 : 22,
    borderRadius: width < 360 ? 22 : 28,
    gap: 12,
    boxShadow: p.name === 'light' ? p.cardShadow : undefined,
  }
  const input = {
    letterSpacing: 0,
    fontSize: 15,
    fontFamily: FACE[400],
    color: p.fg,
    minHeight: 50,
    padding: 10,
    backgroundColor: p.inset,
    borderRadius: 18,
  }
  return (
    <Screen
      kind="pushed"
      title="Cash out"
      actions={<ClusterChip cluster={cluster} short />}
      dock={
        d.order || (terms && !terms.methods.length) ? undefined : (
          <Button busy={f.busy} disabled={f.disabled} onPress={() => void f.start()}>
            {f.action}
          </Button>
        )
      }
    >
      <View style={{ gap: 16 }}>
        <View style={spread}>
          <T role="rowTitle">
            {f.provider} · {f.asset}
          </T>
          <T role="mono">{f.account}</T>
        </View>
        {d.order ? (
          <>
            <View style={panel}>
              <T role="title" accessibilityLiveRegion="polite">
                {f.status?.[0] ?? 'Checking order…'}
              </T>
              {row && (
                <T role="title" tnum>
                  {f.assetAmount(row.amount)} → {f.summary}
                </T>
              )}
              <T role="bodySm">{f.status?.[1]}</T>
              <T role="rowSub">Order ID</T>
              <T role="monoSm" selectable>
                {d.order}
              </T>
              {f.destination && (
                <>
                  <T role="rowSub">Deposit address</T>
                  <T role="monoSm" selectable>
                    {f.destination}
                  </T>
                </>
              )}
              {row?.signature && (
                <>
                  <T role="rowSub">Transaction</T>
                  <T role="monoSm" selectable>
                    {row.signature}
                  </T>
                </>
              )}
            </View>
            {f.canSend && (
              <Button busy={f.busy} onPress={() => void f.check(true)}>
                Review USDC deposit
              </Button>
            )}
            {f.canCheck && (
              <Button kind="secondary" busy={f.busy} onPress={() => void f.check(false)}>
                Check status
              </Button>
            )}
            <Button kind="secondary" onPress={f.reset}>
              View cash-outs
            </Button>
          </>
        ) : (
          <>
            <View style={panel}>
              <View style={spread}>
                <T role="rowTitle">You sell</T>
                <T role="rowTitle">{f.asset}</T>
              </View>
              <TextInput
                accessibilityLabel="Amount to sell"
                editable={!f.busy}
                keyboardType="decimal-pad"
                returnKeyType="done"
                value={d.amount}
                maxLength={18}
                placeholder="0.00"
                placeholderTextColor={p.fg2}
                style={{
                  color: p.fg,
                  fontFamily: FACE[500],
                  fontSize: amountSize(d.amount.length, width, 44),
                  fontVariant: ['tabular-nums'],
                  letterSpacing: 0,
                  textAlign: 'center',
                  padding: 0,
                  minHeight: 54,
                }}
                onChangeText={(amount) => f.edit({ amount })}
              />
              <View style={spread}>
                <T role="bodySm">Payout currency</T>
                <MoneyCurrency
                  title="Payout currency"
                  currency={d.currency}
                  disabled={f.busy}
                  select={(currency) => f.edit({ currency, method: undefined })}
                />
              </View>
              {q && (
                <>
                  <View style={spread}>
                    <T role="bodySm">Provider fee</T>
                    <T tnum>
                      {quotedFiat(q.fee)} {d.currency}
                    </T>
                  </View>
                  {Number(q.extra) > 0 && (
                    <View style={spread}>
                      <T>Other fees</T>
                      <T>
                        {quotedFiat(q.extra)} {d.currency}
                      </T>
                    </View>
                  )}
                  <View style={spread}>
                    <T role="rowTitle">Estimated payout</T>
                    <T role="title" tnum>
                      {quotedFiat(q.total)} {d.currency}
                    </T>
                  </View>
                </>
              )}
            </View>
            <T role="bodySm">{f.warning}</T>
            <View style={spread}>
              <T role="rowTitle">{terms?.countryName ?? 'Country'}</T>
              <TextButton onPress={() => f.setPicker('country')}>Change country</TextButton>
            </View>
            {f.choice && (
              <Option
                title={f.choice.name}
                sub="Payout method"
                glyph="wallet"
                onSelect={() => f.setPicker('method')}
                chevron
              />
            )}
            {f.terms.isFetching && <T role="bodySm">Checking {f.provider}…</T>}
          </>
        )}
        {f.problem && (
          <T role="bodySm" accessibilityLiveRegion="polite">
            {f.problem}
          </T>
        )}
        {!d.order && f.terms.isError && (
          <Button kind="secondary" onPress={() => void f.terms.refetch()}>
            Try again
          </Button>
        )}
        {!d.order && (
          <>
            <Button kind="secondary" href="/send">
              Send USDC to a wallet
            </Button>
            {!!f.records.length && (
              <View>
                <T role="title">Recent cash-outs</T>
                {f.records.map((r) => (
                  <Row
                    key={r.id}
                    glyph="wallet"
                    title={r.title}
                    sub={r.label + ' · ' + new Date(r.at).toLocaleDateString()}
                    subLines={2}
                    onPress={() => f.edit({ order: r.id })}
                  />
                ))}
              </View>
            )}
          </>
        )}
      </View>
      <Sheet
        open={!!picker}
        onClose={() => {
          f.setPicker(null)
          f.setFilter('')
        }}
        title={picker === 'country' ? 'Choose country' : 'Payout method'}
      >
        <View style={{ gap: 10 }}>
          {picker === 'country' ? (
            <>
              <TextInput
                accessibilityLabel="Search countries"
                style={input}
                placeholderTextColor={p.fg2}
                placeholder="Search countries"
                value={f.filter}
                onChangeText={f.setFilter}
                autoCorrect={false}
              />
              {f.countries.map((c) => (
                <Option
                  key={c.code}
                  checked={c.code === terms?.country}
                  title={c.name}
                  onSelect={() => f.edit({ country: c.code, method: undefined })}
                />
              ))}
              {!f.countries.length && <T>No countries match.</T>}
            </>
          ) : picker === 'method' ? (
            terms?.methods.map((m) => (
              <Option
                key={m.id}
                title={m.name}
                checked={f.choice?.id === m.id}
                onSelect={() => f.edit({ method: m.id })}
              />
            ))
          ) : null}
        </View>
      </Sheet>
    </Screen>
  )
}
