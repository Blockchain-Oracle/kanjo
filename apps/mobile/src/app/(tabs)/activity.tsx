import { ACTIVITY_FILTERS, useActivity, sayProblem } from '@kanjo/api-client'
import { CLUSTERS, shortAddress, type ClusterId } from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'
import { Pressable, TextInput, ScrollView, View } from 'react-native'
import { api, queries } from '@/lib/api'
import { LOCALE, usePrefs, useActiveWallet } from '@/lib/prefs'
import { useSession, isSignedIn } from '@/lib/session'
import { useEmber } from '@/lib/theme'
import { useNow } from '@/lib/view'
import { Screen } from '@/ui/screen'
import { T, FACE } from '@/ui/text'
import { go, Button, IconButton, Logo, SkeletonRows, StatusBlock } from '@/ui/parts'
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
      actions={signed ? <IconButton label="Export activity" glyph="export" onPress={() => go('/export')} /> : null}
    >
      {address && signed ? (
        <Feed key={cluster + address} address={address} cluster={cluster} hidden={hidden} />
      ) : (
        <View style={{ gap: 16 }}>
          <StatusBlock title="Your payments and requests" glyph="clock-counter-clockwise">
            <T role="bodySm">Sign in with your wallet to see its {CLUSTERS[cluster].label} history and receipts.</T>
          </StatusBlock>
          <Button href={{ pathname: '/connect', params: { then: '/activity' } }}>{address ? 'Verify this wallet' : 'Set up wallet'}</Button>
        </View>
      )}
    </Screen>
  )
}

function Feed({ cluster, address, hidden }: { cluster: ClusterId; address: string; hidden: boolean }) {
  const p = useEmber()
  const rates = useQuery(queries.rates())
  const a = useActivity(api, { cluster, address }, LOCALE, hidden)
  const { feed, summary } = a
  const search = 'Search payments and requests'
  return (
    <View style={{ gap: 16 }}>
      <T role="rowSub" tone="fg2">
        {CLUSTERS[cluster].label} · {shortAddress(address)} · Kanjo payments
      </T>
      <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: 18, backgroundColor: p.inset, paddingLeft: 14, gap: 8 }}>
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
      {summary ? (
        <View style={{ padding: 16, backgroundColor: p.raised, borderRadius: 22, gap: 10, borderWidth: 1, borderColor: p.line }}>
          <T role="rowTitle">Last 7 days</T>
          {[
            ['Received', summary.received],
            ['Sent', summary.sent],
            ...(summary.sentSol ? [['Paid with SOL', summary.sentSol]] : []),
            ...summary.assets,
          ].map(([label, value]) => (
            <View key={label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'space-between' }}>
              <T role="bodySm" tone="fg2">
                {label}
              </T>
              <T role="buttonSm">{value}</T>
            </View>
          ))}
        </View>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {ACTIVITY_FILTERS.map((value) => (
          <Pressable
            key={value}
            onPress={() => a.setFilter(value)}
            accessibilityRole="button"
            accessibilityState={{ selected: a.filter === value }}
            style={{
              minHeight: 48,
              paddingHorizontal: 16,
              justifyContent: 'center',
              borderRadius: 24,
              backgroundColor: a.filter === value ? p.fg : p.inset,
            }}
          >
            <T role="buttonSm" style={{ color: a.filter === value ? p.surface : p.fg }}>
              {value}
            </T>
          </Pressable>
        ))}
      </ScrollView>
      {feed.isError ? (
        <View style={{ gap: 8 }}>
          <T role="bodySm">{sayProblem(feed.error, 'Couldn’t refresh your activity. Try again.')}</T>
          <Button kind="secondary" onPress={() => void feed.refetch()}>
            Retry
          </Button>
        </View>
      ) : null}
      {feed.isPending ? (
        <SkeletonRows count={4} />
      ) : !feed.isError && !a.groups.length ? (
        <StatusBlock glyph="clock-counter-clockwise" title={a.empty}>
          <T role="bodySm">
            {a.filter === 'All' && !a.input ? 'Your requests and payments will appear here.' : 'Try another search or filter.'}
          </T>
        </StatusBlock>
      ) : null}
      {a.groups.map(([day, rows]) => (
        <View key={day} style={{ gap: 6 }}>
          <T role="rowTitle" tone="fg2" accessibilityRole="header">
            {day}
          </T>
          {rows.map((row) => (
            <Pressable
              key={row.id}
              accessibilityRole="button"
              onPress={() => go({ pathname: '/r/[id]', params: { id: row.id } })}
              style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 12, minHeight: 66 }}
            >
              <Logo
                symbol={row.symbol}
                src={row.image !== undefined ? row.image : rates.data?.value.coins[row.symbol === 'SOL' ? 'solana' : 'usd-coin']?.image}
                size={36}
              />
              <View style={{ flex: 1, gap: 4 }}>
                <T role="rowTitle">{row.name}</T>
                <T role="rowSub" tone="fg2" numberOfLines={2}>
                  {row.detail}
                </T>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4, maxWidth: '45%' }}>
                <T role="rowTitle" style={{ textAlign: 'right' }} tone={row.positive ? 'up' : 'fg'}>
                  {row.amount}
                </T>
                <T role="rowSub" tone="fg2">
                  {row.time}
                </T>
              </View>
            </Pressable>
          ))}
        </View>
      ))}
      {feed.hasNextPage ? (
        <Button kind="secondary" busy={feed.isFetchingNextPage} onPress={() => void feed.fetchNextPage()}>
          Show earlier activity
        </Button>
      ) : null}
    </View>
  )
}
