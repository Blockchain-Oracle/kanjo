import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { Linking, Pressable, TextInput, useWindowDimensions, View } from 'react-native'
import Svg, { Path, Circle } from 'react-native-svg'
import { alertLabels, dateTime, shortAddress, type AlertSample } from '@kanjo/domain'
import { alertValue, describeAlert, useAlerts, alertLink, type AlertCenter, type AlertSeed } from '@kanjo/api-client'
import { api, queries } from '@/lib/api'
import { useAlertWallet } from '@/lib/alerts'
import { useView } from '@/lib/view'
import { usePush } from '@/lib/notifications'
import { useEmber } from '@/lib/theme'
import { Screen } from '@/ui/screen'
import {
  ClusterChip,
  Button,
  amountSize,
  TextButton,
  PriceCredit,
  TerminalCredit,
  SkeletonRows,
  Logo,
} from '@/ui/parts'
import { T, FACE } from '@/ui/text'

const gap = { gap: 14 },
  row = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12 },
  wide = { ...row, justifyContent: 'space-between' as const, flexWrap: 'wrap' as const }
export default function Alerts() {
  const wallet = useAlertWallet()
  const { asset, id, vault, event, review } = useLocalSearchParams<{
    asset?: string
    vault?: string
    id?: string
    event?: string
    review?: string
  }>()
  const { seed, then } = alertLink({ asset, id: Number(id), vault: Number(vault), event })
  return (
    <Screen kind="pushed" title="Alerts" back="/" actions={<ClusterChip cluster="mainnet" short />}>
      {wallet ? (
        <Center key={wallet + then} wallet={wallet} seed={seed} review={review === '1'} />
      ) : (
        <View style={gap}>
          <T role="title">Know when things change</T>
          <T>
            Follow a price, pool liquidity, the top ten holders or your loan health. Sign in with the wallet you want to
            use for alerts.
          </T>
          <Button href={{ pathname: '/connect', params: { then } }}>Connect wallet</Button>
          <Button kind="secondary" href="/explore">
            Explore markets
          </Button>
        </View>
      )}
    </Screen>
  )
}
function Source({ s, locale }: { s: AlertSample; locale: string }) {
  return s.source === 'Jupiter Lend' ? (
    <T role="rowSub">Jupiter Lend · {dateTime(s.at, locale)}</T>
  ) : (
    <>
      <PriceCredit locale={locale} at={s.at} />
      {s.source === 'GeckoTerminal' ? <TerminalCredit locale={locale} at={s.at} /> : null}
    </>
  )
}
function Plot({ a }: { a: AlertCenter }) {
  const p = useEmber()
  const c = a.chart
  if (!c) return null
  return (
    <View
      style={{ gap: 6 }}
      accessible
      accessibilityLabel={
        a.name +
        ' over time. Dashed line at ' +
        a.format(a.boundary) +
        '. ' +
        dateTime(c.start, a.locale) +
        ' to ' +
        dateTime(c.end, a.locale)
      }
    >
      <Svg viewBox="0 0 300 104" height={108} width="100%">
        <Path d={c.target} stroke={p.fg2} strokeDasharray="4 4" fill="none" />
        <Path d={c.value} stroke={p.fg} strokeWidth={2} fill="none" />
        <Circle cx={294} cy={c.y} r={4} stroke={p.ember} strokeWidth={3} fill={p.inset} />
      </Svg>
      <T role="rowSub">
        {a.chartStale ? 'Last available chart · ' : ''}Dashed line · {a.format(a.boundary)}
        {a.loan ? ' at crossing' : ''}
        {'\n'}
        {dateTime(c.start, a.locale)} – {dateTime(c.end, a.locale)}
      </T>
    </View>
  )
}
function Choice({ options }: { options: [string, boolean, () => void][] }) {
  const p = useEmber()
  return (
    <View style={{ ...row, gap: 6, flexWrap: 'wrap' }}>
      {options.map(([label, active, tap]) => (
        <Pressable
          key={label}
          accessibilityRole="button"
          accessibilityState={{ selected: active }}
          onPress={tap}
          style={{
            borderRadius: 28,
            flexGrow: 1,
            minHeight: 48,
            minWidth: 48,
            padding: 10,
            justifyContent: 'center',
            alignItems: 'center',
            backgroundColor: active ? p.fg : p.inset,
          }}
        >
          <T role="label" style={{ color: active ? p.surface : p.fg }}>
            {label}
          </T>
        </Pressable>
      ))}
    </View>
  )
}
function Item({
  symbol,
  image,
  title,
  sub,
  onPress,
  edit = false,
}: {
  symbol: string
  image?: string | null
  title: string
  sub?: string
  onPress: () => void
  edit?: boolean
}) {
  const p = useEmber()
  return (
    <Pressable
      accessibilityRole="button"
      style={{ ...row, paddingVertical: 12, borderBottomColor: p.line, borderBottomWidth: edit ? 0 : 1, minHeight: 62 }}
      onPress={onPress}
    >
      <Logo src={image} symbol={symbol} />
      <View style={{ flex: 1, gap: 5 }}>
        <T role="rowTitle">{title}</T>
        {sub ? <T role="rowSub">{sub}</T> : null}
      </View>
      <T role="bodySm">{edit ? 'Edit' : '›'}</T>
    </Pressable>
  )
}
function PushCard({ wallet }: { wallet: string }) {
  const push = usePush(wallet)
  return (
    <View style={gap}>
      <T role="title">Notifications</T>
      <T role="bodySm">
        {push.state === 'error'
          ? 'Couldn’t confirm notifications on this device. Alerts still appear here.'
          : push.state === 'settings'
            ? 'Notifications are off in system settings. Your history stays here.'
            : push.state === 'on'
              ? 'This phone is registered for this wallet. Notifications hide amounts.'
              : 'Get a private notice on this phone. Your alert history stays available here either way.'}
      </T>
      <Button kind="secondary" busy={push.state === 'busy'} onPress={() => void push.toggle()}>
        {push.label}
      </Button>
    </View>
  )
}
function Center({ wallet, seed, review }: { wallet: string; seed: AlertSeed; review: boolean }) {
  const p = useEmber(),
    view = useView()
  const width = useWindowDimensions().width
  const a = useAlerts(api, queries, wallet, view, seed)
  const { locale, draft, rule, latest, history, snap } = a
  const [crossings, setCrossings] = useState(!!seed.event)
  const root = !draft && !a.picking && !a.eventId
  const field = {
    letterSpacing: 0,
    color: p.fg,
    fontFamily: FACE[500],
    fontSize: 15,
    backgroundColor: p.inset,
    minHeight: 50,
    borderRadius: 18,
    paddingHorizontal: 18,
  }
  const box = { ...gap, padding: 14, borderRadius: 18, backgroundColor: p.inset }
  const consumed = useRef(false)
  const id = a.event?.id
  useEffect(() => {
    if (!review || consumed.current || id !== seed.event || !id || !a.canSwap) return
    consumed.current = true
    router.push({ pathname: '/trade', params: { mint: a.mint, side: 'sell', alert: id } })
  }, [review, id, seed.event, a.canSwap, a.mint])
  return (
    <View style={{ gap: 16 }}>
      <View style={wide}>
        {root ? (
          <View>
            <T role="title">{a.rows.filter((r) => r.active).length} active</T>
            <T role="rowSub">{shortAddress(wallet)} · Mainnet data</T>
          </View>
        ) : (
          <TextButton
            onPress={() => {
              if (!a.busy) a.back()
            }}
          >
            ‹ All alerts
          </TextButton>
        )}
        {root ? (
          <Button small onPress={a.start}>
            New alert
          </Button>
        ) : (
          <T role="rowSub">Mainnet data</T>
        )}
      </View>
      {a.problems ? <T accessibilityRole="alert">{a.problems}</T> : null}
      {history.isError ? (
        <Button kind="secondary" onPress={() => void history.refetch()}>
          Retry alert history
        </Button>
      ) : null}
      {a.picking ? (
        <View style={gap}>
          <T role="title">Choose a market</T>
          <TextInput
            accessibilityLabel="Search markets"
            style={field}
            autoCorrect={false}
            autoCapitalize="none"
            placeholder="Name, ticker or mint"
            placeholderTextColor={p.fg2}
            value={a.query}
            maxLength={80}
            onChangeText={a.search}
          />
          {a.query.trim().length < 2 ? (
            a.quick.map((q) => <Item key={q.ref} symbol={q.symbol} title={q.name} onPress={() => a.choose(q.ref)} />)
          ) : a.hits.length ? (
            a.hits.map((h, i) => (
              <Item
                key={i}
                symbol={h.symbol}
                image={h.image}
                title={h.name}
                sub={h.symbol + ' · ' + h.kind + ' · ' + shortAddress(h.ref)}
                onPress={() => a.choose(h.ref)}
              />
            ))
          ) : a.remote.isError ? (
            <Button kind="secondary" onPress={() => void a.remote.refetch()}>
              Retry search
            </Button>
          ) : a.remote.isFetching ? (
            <SkeletonRows count={2} />
          ) : (
            <T role="rowSub">No matches yet</T>
          )}
          {a.remote.data ? <PriceCredit locale={locale} at={null} /> : null}
          <T role="rowSub">For loan health, open a position in Stock loans.</T>
        </View>
      ) : draft || a.eventId ? (
        <>
          {a.eventId && !a.event ? (
            history.isLoading ? (
              <SkeletonRows />
            ) : (
              <T>This alert is unavailable for this wallet. Check the wallet you used to set it.</T>
            )
          ) : null}
          {rule ? (
            <View style={gap}>
              {latest ? (
                <View style={row}>
                  <Logo symbol={latest.symbol} src={latest.image} />
                  <View style={{ flex: 1 }}>
                    <T role="rowTitle">
                      {latest.symbol} · {a.name}
                    </T>
                    <T role="rowSub">{a.mint ? shortAddress(a.mint) : rule.subject}</T>
                  </View>
                </View>
              ) : a.reading.isLoading ? (
                <SkeletonRows count={1} />
              ) : null}
              {draft && !a.loan && a.options.length > 1 ? (
                <Choice options={a.options.map((k) => [alertLabels[k], rule.kind === k, () => a.measure(k)])} />
              ) : null}
              {a.reading.isError ? (
                <Button kind="secondary" onPress={() => void a.reading.refetch()}>
                  Retry reading
                </Button>
              ) : null}
              {latest ? (
                <View style={box}>
                  <T role="rowSub">
                    {snap ? 'At crossing' : a.reading.isError ? 'Last known' : 'Latest'} · {a.unit}
                  </T>
                  <T role="title" tnum>
                    {a.format(latest.value)}
                  </T>
                  {snap ? (
                    <T role="bodySm">
                      From {a.format(snap.from.value)} · {dateTime(snap.from.at, locale)}
                      {'\n'}
                      {a.shown?.summary} · {dateTime(snap.to.at, locale)}
                    </T>
                  ) : null}
                  <Plot a={a} />
                  <Source s={latest} locale={locale} />
                </View>
              ) : null}
              {draft ? (
                <View style={gap}>
                  {a.loan ? (
                    <>
                      <T role="rowTitle">Buffer above liquidation</T>
                      <Choice
                        options={a.buffers.map((n) => [
                          n + '%',
                          rule.threshold === String(n),
                          () => a.patch({ threshold: String(n) }),
                        ])}
                      />
                      {a.boundary ? (
                        <T>
                          Notify me below {a.format(a.boundary)}. The threshold moves with the loan’s liquidation price.
                        </T>
                      ) : null}
                    </>
                  ) : (
                    <>
                      <Choice
                        options={[
                          ['Rises above', rule.comparator === 'above', () => a.patch({ comparator: 'above' })],
                          ['Falls below', rule.comparator === 'below', () => a.patch({ comparator: 'below' })],
                        ]}
                      />
                      <View style={box}>
                        <T role="rowSub">Threshold · {a.unit}</T>
                        <TextInput
                          accessibilityLabel={'Threshold in ' + a.unit}
                          style={{
                            ...field,
                            fontVariant: ['tabular-nums'],
                            fontSize: Math.min(width < 360 ? 26 : 30, amountSize(rule.threshold.length, width, 38)),
                            fontFamily: FACE[500],
                            paddingHorizontal: 0,
                          }}
                          keyboardType="decimal-pad"
                          returnKeyType="done"
                          placeholder="0.00"
                          placeholderTextColor={p.fg2}
                          value={rule.threshold}
                          maxLength={37}
                          multiline
                          submitBehavior="blurAndSubmit"
                          onChangeText={(value) => a.patch({ threshold: value.replace(',', '.') })}
                        />
                      </View>
                      <Choice
                        options={[-10, -5, 5, 10].map((n) => [
                          (n > 0 ? '+' : '') + n + '%',
                          false,
                          () => a.relative(n),
                        ])}
                      />
                    </>
                  )}
                  <Choice
                    options={[
                      ['Once', rule.frequency === 'once', () => a.patch({ frequency: 'once' })],
                      ['Repeat', rule.frequency === 'repeat', () => a.patch({ frequency: 'repeat' })],
                    ]}
                  />
                  <T role="rowSub">
                    {rule.frequency === 'once'
                      ? 'Turns off after the first crossing.'
                      : 'Alerts again only after the value returns and crosses again.'}
                  </T>
                  {rule.threshold && a.invalid ? <T accessibilityRole="alert">{a.invalid}</T> : null}
                  <Button busy={a.busy} disabled={!a.ready} onPress={a.save}>
                    {draft.edit ? 'Update and activate' : 'Save alert'}
                  </Button>
                </View>
              ) : null}
              {snap && a.event ? (
                <>
                  <T role="rowSub">{a.event.delivery}</T>
                  {a.sample && !a.reading.isError ? (
                    <>
                      <T role="rowTitle">Now · {a.format(a.sample.value)}</T>
                      <Source s={a.sample} locale={locale} />
                    </>
                  ) : null}
                  <T role="bodySm">{a.explanation}</T>
                  {a.canSwap ? (
                    <Button href={{ pathname: '/trade', params: { mint: a.mint, side: 'sell', alert: a.event.id } }}>
                      Review swap
                    </Button>
                  ) : null}
                  {a.loan ? (
                    <Button href={{ pathname: '/loan', params: { vault: rule.vaultId, id: rule.positionId } }}>
                      Check loan
                    </Button>
                  ) : (
                    <Button kind="secondary" href={{ pathname: '/token/[ref]', params: { ref: rule.subject } }}>
                      Open market
                    </Button>
                  )}
                  {a.news.data?.value.items.slice(0, 3).map((story) => (
                    <View key={story.title}>
                      {story.url ? (
                        <TextButton onPress={() => void Linking.openURL(story.url!)}>
                          {story.title + ' ↗\uFE0E'}
                        </TextButton>
                      ) : (
                        <T>{story.title}</T>
                      )}
                      <T role="rowSub">
                        {story.source} · {dateTime(story.posted, locale)}
                      </T>
                    </View>
                  ))}
                  {a.news.data ? <PriceCredit at={a.news.data.fetchedAt} locale={locale} /> : null}
                </>
              ) : null}
            </View>
          ) : null}
        </>
      ) : (
        <>
          {a.saved ? (
            <>
              <T accessibilityLiveRegion="polite">Alert saved. You’ll see crossings here.</T>
              <PushCard wallet={wallet} />
            </>
          ) : null}
          {history.isLoading ? <SkeletonRows /> : null}
          <Choice
            options={[
              ['Rules', !crossings, () => setCrossings(false)],
              ['History', crossings, () => setCrossings(true)],
            ]}
          />
          {crossings && history.data && !a.events.length ? <T role="bodySm">No alerts have triggered yet.</T> : null}
          {crossings && a.events.length ? (
            <View>
              <T role="title">Triggered</T>
              {a.events.map((e) => {
                const { sample, rule, to } = e.snapshot,
                  d = describeAlert(rule, sample, locale)
                return (
                  <Item
                    key={e.id}
                    symbol={sample.symbol}
                    image={sample.image}
                    title={d.title + ' · ' + d.summary}
                    sub={alertValue(rule, to.value, locale) + ' · ' + dateTime(to.at, locale)}
                    onPress={() => a.open(e.id)}
                  />
                )
              })}
            </View>
          ) : null}
          {!crossings && history.data && !a.rows.length ? (
            <View style={box}>
              <T role="title">What should we watch?</T>
              <T role="bodySm">
                Set a price, liquidity or holder threshold. For loan health, open a position in Stock loans.
              </T>
            </View>
          ) : null}
          {!crossings && a.rows.length ? (
            <View>
              <T role="title">Your rules</T>
              {a.rows.map((r) => {
                const d = describeAlert(r.rule, r.sample, locale)
                return (
                  <View key={r.id} style={{ borderBottomWidth: 1, borderColor: p.line }}>
                    <Item
                      symbol={d.title}
                      image={r.sample?.image}
                      title={d.title + ' · ' + d.summary}
                      sub={
                        (r.active ? 'Active' : 'Off') +
                        ' · ' +
                        (r.rule.frequency === 'once' ? 'Once' : 'Repeats') +
                        (r.checkedAt ? ' · Checked ' + dateTime(r.checkedAt, locale) : '')
                      }
                      onPress={() => a.edit(r)}
                      edit
                    />
                    {r.error ? <T role="bodySm">{r.error}</T> : null}
                    <View style={wide}>
                      {a.removing === r.id ? (
                        <>
                          <TextButton onPress={() => a.remove('')}>Keep</TextButton>
                          <TextButton onPress={() => a.change(r, 'remove')}>Confirm removal</TextButton>
                        </>
                      ) : (
                        <>
                          <TextButton onPress={() => a.change(r, r.active ? 'pause' : 'resume')}>
                            {r.active ? 'Pause' : 'Resume'}
                          </TextButton>
                          <TextButton onPress={() => a.remove(r.id)}>Remove</TextButton>
                        </>
                      )}
                    </View>
                  </View>
                )
              })}
            </View>
          ) : null}
          {a.events.length || a.rows.length ? (
            <>
              <PriceCredit locale={locale} at={null} />
              <TerminalCredit locale={locale} at={null} />
            </>
          ) : null}
          {!a.saved && a.rows.length ? <PushCard wallet={wallet} /> : null}
        </>
      )}
    </View>
  )
}
