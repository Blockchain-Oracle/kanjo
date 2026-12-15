import { useFunding } from '@kanjo/api-client'
import { cardMethods, PublicIdSchema, CLUSTERS, lockedFiat } from '@kanjo/domain'
import { router, useLocalSearchParams } from 'expo-router'
import * as Browser from 'expo-web-browser'
import { Platform, TextInput, View, useWindowDimensions } from 'react-native'
import { api } from '@/lib/api'
import { useCardStore } from '@/lib/funding'
import { usePrefs, useActiveWallet } from '@/lib/prefs'
import { isSignedIn, useSession } from '@/lib/session'
import { useEmber } from '@/lib/theme'
import { useNow } from '@/lib/view'
import { MoneyCurrency } from '@/ui/preferences'
import { Sheet } from '@/ui/sheet'
import { Screen } from '@/ui/screen'
import { Button, amountSize, ClusterChip, Option, Row, TextButton } from '@/ui/parts'
import { T, FACE } from '@/ui/text'

export default function Card() {
  const { request, resume, order } = useLocalSearchParams<{ request?: string; resume?: string; order?: string }>()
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
  const store = useCardStore(cluster, currency, wallet, request, resume)
  const requestId = PublicIdSchema.safeParse(request).data
  const f = useFunding({
    api,
    cluster,
    wallet,
    request,
    returned: order,
    store,
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    theme: p.name,
    setup: () =>
      router.push({
        pathname: '/connect',
        params: { then: '/card?resume=' + store.get().key + (requestId ? '&request=' + requestId : '') },
      }),
    open: async (url) => {
      await Browser.openBrowserAsync(url, { presentationStyle: Browser.WebBrowserPresentationStyle.PAGE_SHEET })
    },
  })
  const d = f.draft,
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
  const picker = f.picker,
    list = f.countries
  return (
    <Screen
      kind="pushed"
      title="Card top-up"
      actions={<ClusterChip cluster={cluster} short />}
      dock={
        d.order ? undefined : (
          <Button busy={f.busy} disabled={f.disabled} onPress={() => void f.launch()}>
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
          <T role="mono">{f.scope}</T>
        </View>
        {d.order ? (
          <>
            <View style={panel}>
              <T role="title" accessibilityLiveRegion="polite">
                {f.label}
              </T>
              {f.delivery && (
                <T role="titleLg" tnum numberOfLines={1}>
                  {f.delivery}
                </T>
              )}
              {f.orderText && <T role="bodySm">{f.orderText}</T>}
              {f.row?.currency && (
                <T role="rowTitle">
                  {lockedFiat(f.row.minor, f.row.currency, 'en-US')} · {CLUSTERS[cluster].label}
                </T>
              )}
              <T role="rowSub">Order ID</T>
              <T role="monoSm" selectable>
                {d.order}
              </T>
              {f.row?.signature && (
                <>
                  <T role="rowSub">Transaction</T>
                  <T role="monoSm" selectable>
                    {f.row.signature}
                  </T>
                </>
              )}
            </View>
            {f.row?.requestId && (
              <>
                <T role="bodySm">
                  Your wallet top-up doesn’t pay the bill. Review the current amount and approve payment in your wallet.
                </T>
                <Button href={{ pathname: '/r/[id]', params: { id: f.row.requestId } }}>Return to request</Button>
              </>
            )}
            {f.canRefresh && (
              <Button busy={f.busy} onPress={() => void f.refresh()}>
                Check status
              </Button>
            )}
            <Button kind="secondary" onPress={() => f.select(null)}>
              {f.active ? 'View all top-ups' : 'Back to card funding'}
            </Button>
          </>
        ) : (
          <>
            <View style={panel}>
              <View style={spread}>
                <T role="rowTitle">You pay</T>
                <MoneyCurrency
                  title="Payment currency"
                  currency={d.currency}
                  disabled={f.busy}
                  select={(currency) => f.edit({ currency })}
                />
              </View>
              <TextInput
                accessibilityLabel="Card amount"
                editable={!f.busy}
                keyboardType="decimal-pad"
                returnKeyType="done"
                value={d.amount}
                placeholder="0.00"
                placeholderTextColor={p.fg2}
                maxLength={12}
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
              {terms?.min && (
                <T role="rowSub">
                  Minimum {terms.min} {d.currency}
                </T>
              )}
              {f.rows.map(([label, value]) => (
                <View key={label} style={spread}>
                  <T role="bodySm">{label}</T>
                  <T role="rowTitle" tnum>
                    {value}
                  </T>
                </View>
              ))}
            </View>
            <T role="bodySm">{f.warning}</T>
            <View style={spread}>
              <T role="rowTitle">{f.countryName}</T>
              <TextButton onPress={() => f.setPicker('country')}>Change country</TextButton>
            </View>
            {!!f.options.length && (
              <Option
                glyph="credit-card"
                title={f.methodName}
                sub="Pay with"
                marks={
                  d.method === 'card' ? ['visa', 'mastercard'] : d.method === 'apple' ? ['apple_pay'] : ['google_pay']
                }
                chevron
                onSelect={() => f.setPicker('method')}
              />
            )}
            {f.terms.isFetching && (
              <T role="bodySm" accessibilityLiveRegion="polite">
                Checking {f.provider}…
              </T>
            )}
            {wallet && (
              <>
                <T role="rowSub">
                  {f.asset} goes to this {CLUSTERS[cluster].label} wallet
                </T>
                <T role="mono" selectable>
                  {wallet}
                </T>
              </>
            )}
            {f.requestId && (
              <T role="bodySm">Adding money won’t pay this request. Return for a fresh quote and approve separately.</T>
            )}
          </>
        )}
        {!!f.message && (
          <T role="bodySm" accessibilityLiveRegion="polite">
            {f.message}
          </T>
        )}
        {!d.order && f.terms.isError && (
          <Button kind="secondary" onPress={() => void f.terms.refetch()}>
            Try again
          </Button>
        )}
        {!d.order && !!f.records.length && (
          <View>
            <T role="title">Recent top-ups</T>
            {f.records.map((record) => (
              <Row
                key={record.id}
                glyph="credit-card"
                title={record.title}
                sub={record.label + ' · ' + new Date(record.createdAt).toLocaleDateString()}
                subLines={2}
                onPress={() => f.select(record.id)}
              />
            ))}
          </View>
        )}
      </View>
      <Sheet
        open={!!picker}
        onClose={() => {
          f.setPicker(null)
          f.setSearch('')
        }}
        title={picker === 'country' ? 'Choose country' : 'Pay with'}
      >
        <View style={{ gap: 10 }}>
          {picker === 'country' ? (
            <>
              <TextInput
                accessibilityLabel="Search countries"
                style={input}
                placeholderTextColor={p.fg2}
                placeholder="Search countries"
                value={f.search}
                onChangeText={f.setSearch}
                autoCorrect={false}
              />
              {list.map((c) => (
                <Option
                  key={c.code}
                  checked={c.code === terms?.country}
                  title={c.name}
                  onSelect={() => f.edit({ country: c.code, method: 'card' })}
                />
              ))}
              {!list.length && <T>No countries match.</T>}
            </>
          ) : picker === 'method' ? (
            f.options.map((m) => (
              <Option
                key={m}
                title={cardMethods[m]}
                checked={d.method === m}
                marks={m === 'card' ? ['visa', 'mastercard'] : m === 'apple' ? ['apple_pay'] : ['google_pay']}
                onSelect={() => f.edit({ method: m })}
              />
            ))
          ) : null}
        </View>
      </Sheet>
    </Screen>
  )
}
