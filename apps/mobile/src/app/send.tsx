import { useState } from 'react'
import { Sheet } from '@/ui/sheet'
import { useSend, useAssetBalance } from '@kanjo/api-client'
import { CLUSTERS, shortAddress } from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { TextInput, View, useWindowDimensions } from 'react-native'
import { api, queries } from '@/lib/api'
import { usePrefs, useActiveWallet } from '@/lib/prefs'
import { isSignedIn, useSession } from '@/lib/session'
import { useSendStores } from '@/lib/send'
import { useEmber } from '@/lib/theme'
import { useNow } from '@/lib/view'
import { Screen } from '@/ui/screen'
import { Button, amountSize, ClusterChip, Logo, Row, TextButton } from '@/ui/parts'
import { T, FACE } from '@/ui/text'

export default function Send() {
  const { to, resume } = useLocalSearchParams<{ to?: string; resume?: string }>()
  const width = useWindowDimensions().width
  const { cluster, currency, hidden } = usePrefs()
  const wallet = useActiveWallet()
  const sender = wallet?.cluster === cluster ? wallet.address : undefined
  const session = useSession(),
    now = useNow()
  const verified = isSignedIn(sender, session) && Date.parse(session?.expiresAt ?? '') > now
  const p = useEmber()
  const [contacts, openContacts] = useState(false)
  const [search, setSearch] = useState('')
  const balance = useAssetBalance(queries, cluster, hidden ? '' : (sender ?? ''), CLUSTERS[cluster].usdcMint)
  const rates = useQuery(queries.rates())
  const stores = useSendStores(cluster, verified ? sender : undefined, resume)
  const s = useSend({
    ...stores,
    api,
    cluster,
    sender,
    verified,
    fiatCurrency: currency,
    initial: to,
    open: (id) => router.push({ pathname: '/r/[id]', params: { id } }),
    setup: () => router.push({ pathname: '/connect', params: { then: '/send?resume=' + stores.draft.get().key } }),
  })
  const input = {
    fontSize: 15,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 13,
    minHeight: 52,
    backgroundColor: p.inset,
    color: p.fg,
    fontFamily: FACE[400],
  }
  const hasContacts = verified && !!(s.saved.length || s.previous.length)
  function select(to: string) {
    s.edit({ to })
    openContacts(false)
  }
  return (
    <Screen
      kind="pushed"
      title="Send"
      actions={<ClusterChip cluster={cluster} short />}
      dock={
        <Button disabled={s.disabled} busy={s.busy} onPress={() => void s.review()}>
          {s.action}
        </Button>
      }
    >
      <View style={{ gap: 16 }}>
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <T role="title">To</T>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              {hasContacts ? (
                <TextButton
                  onPress={() => {
                    setSearch('')
                    openContacts(true)
                  }}
                >
                  Contacts
                </TextButton>
              ) : null}
              <TextButton onPress={() => router.push('/scan')}>Scan QR</TextButton>
            </View>
          </View>
          <TextInput
            editable={!s.busy}
            accessibilityLabel="Recipient address"
            autoCorrect={false}
            spellCheck={false}
            autoCapitalize="none"
            value={s.to}
            maxLength={128}
            placeholder="Solana wallet address"
            placeholderTextColor={p.fg2}
            multiline
            style={{ ...input, fontFamily: FACE.mono, fontSize: 14 }}
            onChangeText={(to) => s.edit({ to })}
          />
          <T accessibilityLiveRegion="polite" role="bodySm" tone={s.problem ? 'fail' : 'fg2'}>
            {s.verdict}
          </T>
          {s.canRetry && <TextButton onPress={s.retry}>Check again</TextButton>}
          {s.valid && verified && (
            <>
              {s.naming && (
                <TextInput
                  style={input}
                  value={s.name}
                  onChangeText={s.setName}
                  accessibilityLabel="Recipient name"
                  placeholder="Name on this device"
                  placeholderTextColor={p.fg2}
                  maxLength={32}
                />
              )}
              <TextButton onPress={s.toggleSaved}>
                {s.contact
                  ? 'Remove ' + s.contact.name + ' from saved'
                  : s.naming
                    ? 'Save on this device'
                    : 'Save recipient'}
              </TextButton>
            </>
          )}
        </View>
        <View style={{ padding: 16, gap: 8, borderRadius: 18, backgroundColor: p.inset }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <T role="rowTitle" style={{ flex: 1 }}>
              You send
            </T>
            <Logo size={24} symbol="USDC" src={rates.data?.value.coins['usd-coin']?.image} />
            <T role="rowTitle">USDC</T>
          </View>
          <TextInput
            editable={!s.busy}
            accessibilityLabel="USDC amount"
            keyboardType="decimal-pad"
            returnKeyType="done"
            value={s.amount}
            maxLength={21}
            placeholder="0.00"
            placeholderTextColor={p.fg2}
            style={{
              fontFamily: FACE[500],
              fontSize: amountSize(s.amount.length, width, 32),
              fontVariant: ['tabular-nums'],
              letterSpacing: -1,
              textAlign: 'center',
              color: p.fg,
              minHeight: 64,
            }}
            onChangeText={(amount) => s.edit({ amount: amount.replace(',', '.') })}
          />
          {s.amountError ? (
            <T role="bodySm" tone="fail">
              {s.amountError}
            </T>
          ) : null}
          <T role="rowSub" tone="fg2">
            {balance.amount != null ? balance.amount + ' USDC held · ' : ''}
            {sender ? 'From ' + shortAddress(sender) + ' · ' : ''}Solana {CLUSTERS[cluster].label}
          </T>
        </View>
        {s.message ? (
          <T role="bodySm" tone="fail">
            {s.message}
          </T>
        ) : null}
        {s.reviewed ? (
          <Button kind="secondary" onPress={s.reset}>
            Start another send
          </Button>
        ) : null}
        {hasContacts ? (
          <Sheet title="Choose recipient" open={contacts} onClose={() => openContacts(false)}>
            <TextInput
              style={input}
              accessibilityLabel="Search saved recipients"
              value={search}
              placeholder="Name or address"
              placeholderTextColor={p.fg3}
              autoCorrect={false}
              autoCapitalize="none"
              onChangeText={setSearch}
            />
            {verified && s.saved.length > 0 ? (
              <View>
                <T role="title">Saved on this device</T>
                {s.saved
                  .filter((item) =>
                    (item.name + ' ' + item.address)
                      .toLowerCase()
                      .includes(search.trim().replace(/^@/, '').toLowerCase()),
                  )
                  .map((item) => (
                    <Row
                      key={item.address}
                      glyph="wallet"
                      title={item.name}
                      sub={shortAddress(item.address)}
                      onPress={() => select(item.address)}
                    />
                  ))}
              </View>
            ) : null}
            {verified && s.previous.length > 0 ? (
              <View>
                <T role="title">Recent recipients</T>
                {s.previous
                  .filter((item) => item.includes(search.trim()))
                  .map((item) => (
                    <Row
                      key={item}
                      glyph="clock-counter-clockwise"
                      title={shortAddress(item)}
                      sub="Sent on this network"
                      onPress={() => select(item)}
                    />
                  ))}
              </View>
            ) : null}
          </Sheet>
        ) : null}
      </View>
    </Screen>
  )
}
