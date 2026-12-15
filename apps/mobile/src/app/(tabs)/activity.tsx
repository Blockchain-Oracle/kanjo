import { useActivity, sayProblem } from '@kanjo/api-client'
import { CLUSTERS, shortAddress, type ClusterId } from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'
import { Linking, Pressable, TextInput, ScrollView, View } from 'react-native'
import { api, queries } from '@/lib/api'
import { LOCALE, usePrefs, useActiveWallet } from '@/lib/prefs'
import { useSession, isSignedIn } from '@/lib/session'
import { useEmber } from '@/lib/theme'
import { useNow } from '@/lib/view'
import { Screen } from '@/ui/screen'
import { T, FACE } from '@/ui/text'
import {
  ClusterChip,
  Inset,
  PriceCredit,
  RpcCredit,
  TerminalCredit,
  go,
  Button,
  IconButton,
  Logo,
  SkeletonRows,
  StatusBlock,
} from '@/ui/parts'
import { Icon } from '@/ui/marks'

export default function Activity() {
  const { cluster, hidden } = usePrefs()
  const address = useActiveWallet()?.address
  const session = useSession()
  const now = useNow()
  const signed = isSignedIn(address, session) && Date.parse(session?.expiresAt ?? '') > now
  return (
    <Screen
      kind="root"
      title="Activity"
      withNav
      refresh
      actions={
        <>
          <ClusterChip cluster={cluster} short />
          {signed ? <IconButton label="Export activity" glyph="export" onPress={() => go('/export')} /> : null}
        </>
      }
    >
      {address && signed ? (
        <Feed key={cluster + address} address={address} cluster={cluster} hidden={hidden} />
      ) : (
        <View style={{ gap: 16 }}>
          <StatusBlock center tone="ember" title="Your payments and requests" glyph="clock-counter-clockwise">
            <T role="bodySm">Sign in with your wallet to see its {CLUSTERS[cluster].label} history and receipts.</T>
          </StatusBlock>
          <Button href="/request" kind="secondary">
            Ask a friend
          </Button>
          <Button href={{ pathname: '/connect', params: { then: '/activity' } }}>
            {address ? 'Verify this wallet' : 'Set up wallet'}
          </Button>
        </View>
      )}
    </Screen>
  )
}

function Feed({ cluster, address, hidden }: { cluster: ClusterId; address: string; hidden: boolean }) {
  const p = useEmber()
  const rates = useQuery(queries.rates())
  const { currency } = usePrefs()
  const a = useActivity(api, { cluster, address, currency }, LOCALE, hidden)
  const { swaps } = a
  const showSwaps = cluster === 'mainnet' && (a.filter === 'All' || a.filter === 'Swaps')
  const only = a.filter === 'Swaps'
  const { feed, summary } = a
  const search = showSwaps ? 'Search activity' : 'Search payments'
  return (
    <View style={{ gap: 16 }}>
      <T role="rowSub" tone="fg2">
        {CLUSTERS[cluster].label} · {shortAddress(address)} ·{' '}
        {cluster === 'mainnet' ? 'Payments and swaps' : 'Kanjo payments'}
      </T>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          borderRadius: 18,
          backgroundColor: p.inset,
          paddingLeft: 14,
          gap: 8,
        }}
      >
        <Icon name="magnifying-glass" color={p.fg2} />
        <TextInput
          accessibilityLabel={search}
          maxLength={100}
          placeholder={search}
          placeholderTextColor={p.fg2}
          value={a.input}
          onChangeText={a.setInput}
          autoCorrect={false}
          autoCapitalize="none"
          style={{ minHeight: 50, flex: 1, fontFamily: FACE[400], fontSize: 15, color: p.fg }}
        />
        {!!a.input && <IconButton glyph="x" label="Clear search" onPress={() => a.setInput('')} />}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {a.filters.map((value) => (
          <Pressable
            key={value}
            onPress={() => a.setFilter(value)}
            accessibilityRole="button"
            accessibilityState={{ selected: a.filter === value }}
            style={{
              minHeight: 44,
              paddingHorizontal: 13,
              justifyContent: 'center',
              borderRadius: 24,
              backgroundColor: a.filter === value ? p.fg : p.inset,
            }}
          >
            <T role="label" style={{ color: a.filter === value ? p.surface : p.fg }}>
              {value}
            </T>
          </Pressable>
        ))}
      </ScrollView>
      {showSwaps ? (
        <View style={{ gap: 12 }}>
          {swaps.history.isError ? (
            <Button kind="secondary" onPress={() => void swaps.history.refetch()}>
              Retry swap history
            </Button>
          ) : null}
          {swaps.history.isPending ? <SkeletonRows count={1} /> : null}
          {swaps.summary ? (
            <View style={{ gap: 5 }}>
              <T role="rowTitle">Swaps · last 7 days</T>
              <T>{swaps.summary}</T>
              {swaps.realized ? <T role="rowSub">{swaps.realized}</T> : null}
            </View>
          ) : null}
          {swaps.partial ? <T role="bodySm">Some swaps may be missing or out of date.</T> : null}
          {only && !swaps.groups.length && swaps.history.data ? (
            <T role="bodySm">No matching swaps in the loaded dates.</T>
          ) : null}
          {(only ? swaps.groups : swaps.groups.slice(0, 3)).map((g) => (
            <View key={g.id} style={{ gap: 8, paddingVertical: 8, borderBottomColor: p.line, borderBottomWidth: 1 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: g.id === swaps.selected }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 62 }}
                onPress={() => swaps.select(swaps.selected === g.id ? '' : g.id)}
              >
                <Logo src={g.image} symbol={g.symbol} size={36} />
                <View style={{ flex: 1, gap: 4 }}>
                  <T role="rowTitle">{g.title}</T>
                  <T role="rowSub">{g.time}</T>
                  <T role="rowSub">{g.note}</T>
                </View>
                <T role="rowTitle" style={{ maxWidth: '40%', textAlign: 'right' }}>
                  {g.amount} ›
                </T>
              </Pressable>
              {g.id === swaps.selected ? (
                <View style={{ gap: 12, padding: 14, backgroundColor: p.inset, borderRadius: 18 }}>
                  <T role="rowTitle">{g.evidence}</T>
                  {g.lines.map((l) => (
                    <View key={l.id} style={{ gap: 5 }}>
                      <T role="bodySm">{l.name}</T>
                      <T role="monoSm">{l.mints}</T>
                      <T role="rowTitle">{l.price}</T>
                      <T role="rowSub">{l.source}</T>
                    </View>
                  ))}
                  <T role="bodySm">Network fee · {g.fee}</T>
                  <Button kind="secondary" onPress={() => void Linking.openURL(g.url)}>
                    Open Solana Explorer
                  </Button>
                </View>
              ) : null}
            </View>
          ))}
          {only && swaps.from ? <T role="rowSub">Showing back to {swaps.from}</T> : null}
          {only && swaps.history.hasNextPage ? (
            <Button
              kind="secondary"
              busy={swaps.history.isFetchingNextPage}
              onPress={() => void swaps.history.fetchNextPage()}
            >
              {swaps.isMore ? 'More swaps' : 'Previous 30 days'}
            </Button>
          ) : null}
          {!only && (swaps.groups.length > 3 || swaps.history.hasNextPage) ? (
            <Button kind="secondary" onPress={() => a.setFilter('Swaps')}>
              View swap history
            </Button>
          ) : null}
          {swaps.groups.length || swaps.summary ? (
            <>
              <PriceCredit locale={LOCALE} at={swaps.at} />
              <TerminalCredit locale={LOCALE} at={swaps.at} />
              <RpcCredit cluster={cluster} locale={LOCALE} at={null} />
            </>
          ) : null}
        </View>
      ) : null}
      {!only && feed.isError ? (
        <View style={{ gap: 8 }}>
          <T role="bodySm">{sayProblem(feed.error, 'Couldn’t refresh your activity. Try again.')}</T>
          <Button kind="secondary" onPress={() => void feed.refetch()}>
            Retry
          </Button>
        </View>
      ) : null}
      {!only && feed.isPending ? (
        <SkeletonRows count={4} />
      ) : !only &&
        !feed.isError &&
        !a.groups.length &&
        !(showSwaps && (swaps.groups.length || swaps.history.isPending)) ? (
        <View style={{ gap: 12 }}>
          <StatusBlock glyph="clock-counter-clockwise" title={a.empty}>
            <T role="bodySm">
              {a.filter === 'All' && !a.input
                ? cluster === 'mainnet'
                  ? 'Your payments, requests and swaps will appear here.'
                  : 'Your requests and payments will appear here.'
                : 'Try another search or filter.'}
            </T>
          </StatusBlock>
          {a.filter === 'All' && !a.input ? (
            <Button href="/request">Ask a friend</Button>
          ) : (
            <Button
              kind="secondary"
              onPress={() => {
                a.setFilter('All')
                a.setInput('')
              }}
            >
              Clear filters
            </Button>
          )}
        </View>
      ) : null}
      {!only &&
        a.groups.map(([day, rows]) => (
          <View key={day} style={{ gap: 6 }}>
            <T role="title" accessibilityRole="header">
              {day === 'Needs a look' ? 'Needs you' : day}
            </T>
            {rows.map((row) => (
              <Pressable
                key={row.id}
                accessibilityRole="button"
                onPress={() => go({ pathname: '/r/[id]', params: { id: row.id } })}
                style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 12, minHeight: 62 }}
              >
                <Logo
                  symbol={row.symbol}
                  src={
                    row.image !== undefined
                      ? row.image
                      : rates.data?.value.coins[row.symbol === 'SOL' ? 'solana' : 'usd-coin']?.image
                  }
                  size={36}
                />
                <View style={{ flex: 1, gap: 4 }}>
                  <T role="rowTitle">{row.name}</T>
                  <T role="rowSub" tone="fg2">
                    {row.detail}
                  </T>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4, maxWidth: '45%' }}>
                  <T role="rowTitle" tnum style={{ textAlign: 'right' }} tone={row.positive ? 'up' : 'fg'}>
                    {row.amount}
                  </T>
                  <T role="rowSub" tone="fg2">
                    {row.time}
                  </T>
                  {row.value ? (
                    <T role="rowSub" style={{ textAlign: 'right' }}>
                      {row.value}
                    </T>
                  ) : null}
                </View>
              </Pressable>
            ))}
          </View>
        ))}
      {!only && a.groups.length && cluster === 'mainnet' ? <PriceCredit locale={LOCALE} at={null} /> : null}
      {summary ? (
        <Inset>
          <T role="rowTitle">Weekly summary · Last 7 days</T>
          {[
            ['Received', summary.received],
            ['Sent', summary.sent],
            ...(summary.sentSol ? [['Paid with SOL', summary.sentSol]] : []),
            ...summary.assets,
          ].map(([label, value]) => (
            <View
              key={label}
              style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'space-between' }}
            >
              <T role="bodySm" tone="fg2">
                {label}
              </T>
              <T role="buttonSm">{value}</T>
            </View>
          ))}
        </Inset>
      ) : null}
      {feed.hasNextPage ? (
        <Button kind="secondary" busy={feed.isFetchingNextPage} onPress={() => void feed.fetchNextPage()}>
          Show earlier activity
        </Button>
      ) : null}
    </View>
  )
}
