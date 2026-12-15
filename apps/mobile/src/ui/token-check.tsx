import { useState } from 'react'
import { Linking, Pressable, TextInput, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { router } from 'expo-router'
import { chartShape, count, percent } from '@kanjo/domain'
import { useCheckPicker, useTokenCheck, marketPanels, type ResearchSection } from '@kanjo/api-client'
import { queries } from '@/lib/api'
import { useView } from '@/lib/view'
import { useEmber } from '@/lib/theme'
import { CopyButton, Logo, PriceCredit, TerminalCredit, TextButton, SkeletonRows } from './parts'
import { Sheet, SheetRadioRow } from './sheet'
import { T, FACE } from './text'

export function TokenCheck({ close }: { close: () => void }) {
  const p = useEmber(),
    view = useView(),
    d = useCheckPicker(queries)
  return (
    <Sheet title={d.selected?.name ?? 'Token check'} open onClose={close}>
      {d.selected ? (
        <View style={{ gap: 12 }}>
          <TextButton onPress={() => d.choose(undefined)}>Change token</TextButton>
          <CheckDetails asset={d.selected.ref} pool={d.selected.pool} />
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          <TextInput
            autoCorrect={false}
            autoCapitalize="none"
            accessibilityLabel="Search crypto"
            placeholder="Search tokens or pools"
            placeholderTextColor={p.fg2}
            value={d.input}
            onChangeText={d.change}
            maxLength={80}
            style={{
              letterSpacing: 0,
              minHeight: 52,
              borderRadius: 18,
              paddingHorizontal: 16,
              backgroundColor: p.inset,
              color: p.fg,
              fontFamily: FACE[400],
              fontSize: 15,
            }}
          />
          {d.rows.map((item) => (
            <SheetRadioRow
              key={item.pool ?? item.ref}
              lead={<Logo src={item.image} symbol={item.symbol} size={32} />}
              title={item.name}
              sub={item.caption}
              checked={false}
              onPress={() => d.choose(item)}
            />
          ))}
          {d.busy ? (
            <SkeletonRows count={2} />
          ) : !d.rows.length ? (
            <T role="bodySm">No matching crypto assets.</T>
          ) : null}
          {d.more ? <TextButton onPress={d.more}>Show more</TextButton> : null}
          {d.partial ? <TextButton onPress={d.retry}>Retry missing markets</TextButton> : null}
          <PriceCredit at={d.at} locale={view.locale} stale={d.stale} />
        </View>
      )}
    </Sheet>
  )
}
function CheckDetails({ asset, pool }: { asset: string; pool?: string }) {
  const view = useView(),
    a = useTokenCheck(queries, asset)
  const [full, setFull] = useState(false)
  const sections = marketPanels(a, view, pool, full)
  if (a.busy) return <SkeletonRows count={3} />
  if (!sections.length)
    return (
      <View>
        <T role="bodySm">Token checks unavailable.</T>
        <TextButton onPress={a.retry}>Retry</TextButton>
      </View>
    )
  return (
    <Research
      sections={sections}
      locale={view.locale}
      choice={a.choice}
      select={a.select}
      full={full}
      toggleValues={() => setFull(!full)}
    />
  )
}

/** Use the current asset’s mint response without starting the Markets analytics queries. */
export function MintChecks({
  mint,
  facts,
  locale,
}: {
  mint: string
  facts: NonNullable<ReturnType<typeof useTokenCheck>['facts']>
  locale: string
}) {
  const authority = (address?: string | null) =>
    !facts.authoritiesChecked ? 'Unavailable' : address ? 'Active' : 'Revoked'
  const flag = String(facts.honeypot)
  return (
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <T role="monoSm" selectable style={{ flex: 1 }}>
          {mint}
        </T>
        <CopyButton text={mint} label="Copy Solana mint" />
      </View>
      <Figures
        items={[
          ['Holders', facts.holders == null ? 'Unavailable' : count(facts.holders, locale)],
          ['Top 10 share', facts.top10 == null ? 'Unavailable' : percent(facts.top10, locale)],
          ['Mint authority', authority(facts.mintAuthority)],
          ['Freeze authority', authority(facts.freezeAuthority)],
          ['Honeypot check', flag === 'true' ? 'Flagged' : flag === 'false' ? 'Not flagged' : 'Unavailable'],
        ]}
      />
      <T role="bodySm">Token checks can’t guarantee safety.</T>
      <TerminalCredit at={undefined} locale={locale} />
    </View>
  )
}

function Figures({ items }: { items: [string, string][] }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 }}>
      {items.map(([label, value]) => (
        <View style={{ width: '50%', paddingRight: 6 }} key={label}>
          <T role="rowSub">{label}</T>
          <T role="rowTitle" tnum>
            {value}
          </T>
        </View>
      ))}
    </View>
  )
}
function Research({
  sections,
  locale,
  choice,
  select,
  full,
  toggleValues,
}: {
  sections: ResearchSection[]
  locale: string
  choice: string
  select: (name: string) => void
  full: boolean
  toggleValues: () => void
}) {
  const p = useEmber()
  const [more, expand] = useState<string[]>([])
  const [expanded, toggle] = useState('')
  const selected = sections.find((t) => t.name === choice) ?? sections[0]
  if (!selected) return null
  const meter = (value: number, split = false) => (
    <View style={{ height: 6, backgroundColor: split ? p.fg2 : p.inset, borderRadius: 4, overflow: 'hidden' }}>
      <View
        style={{
          height: 6,
          width: (Math.max(0, Math.min(100, value)) + '%') as `${number}%`,
          backgroundColor: p.ember,
        }}
      />
    </View>
  )
  return (
    <View style={{ gap: 16 }}>
      {sections.length > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
          {sections.map((t) => (
            <Pressable
              key={t.name}
              accessibilityRole="tab"
              accessibilityState={{ selected: t === selected }}
              onPress={() => select(t.name)}
              style={{
                minHeight: 44,
                flexGrow: 1,
                paddingHorizontal: 10,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 999,
                backgroundColor: t === selected ? p.fg : p.inset,
              }}
            >
              <T role="label" style={{ color: t === selected ? p.emberInk : p.fg2 }}>
                {t.name}
              </T>
            </Pressable>
          ))}
        </View>
      ) : null}
      {selected.panels.map((item, i) => (
        <View key={item.title + i} style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <T role="title" style={{ flex: 1 }} accessibilityRole="header">
              {item.title}
            </T>
            {i === 0 && item.figures && selected.name !== 'Holders' ? (
              <TextButton onPress={toggleValues}>{full ? 'Compact' : 'Full figures'}</TextButton>
            ) : null}
          </View>
          {item.figures ? <Figures items={item.figures} /> : null}
          {item.split ? meter((100 * item.split.buys) / (item.split.buys + item.split.sells), true) : null}
          {item.points && item.points.length > 1 ? (
            <Svg width="100%" height={76} viewBox="0 0 320 76" preserveAspectRatio="none" accessible={false}>
              <Path d={chartShape(item.points, 320, 76).path} fill="none" stroke={p.ember} strokeWidth={2} />
            </Svg>
          ) : null}
          {item.note ? <T role="rowSub">{item.note}</T> : null}
          {item.rows && item.rows.length > 3 ? (
            <TextButton
              onPress={() =>
                expand((v) => (v.includes(item.title) ? v.filter((k) => k !== item.title) : [...v, item.title]))
              }
            >
              {more.includes(item.title)
                ? 'Show less'
                : item.title === 'Token check'
                  ? 'Token controls and checks'
                  : 'Show all ' + item.rows.length}
            </TextButton>
          ) : null}
          {item.rows?.slice(0, more.includes(item.title) ? undefined : 3).map((r, j) => {
            const active = !!r.address && expanded === r.address
            const action = r.mint || r.href || r.address
            const details = (
              <View
                style={{
                  gap: 7,
                  paddingVertical: 10,
                  minHeight: 48,
                  justifyContent: 'center',
                  borderTopWidth: 1,
                  borderColor: p.line,
                }}
              >
                <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                  {r.logo ? <Logo src={r.logo} symbol={r.label} size={32} /> : null}
                  <View style={{ flex: 1, gap: 3 }}>
                    <T role="rowTitle">
                      {r.label}
                      {r.href ? ' ↗\uFE0E' : r.mint ? ' ›' : ''}
                    </T>
                    {r.sub ? <T role="rowSub">{r.sub}</T> : null}
                  </View>
                  {r.value ? (
                    <T role="rowTitle" tnum style={{ maxWidth: '48%', textAlign: 'right' }}>
                      {r.value}
                    </T>
                  ) : null}
                  {r.address ? <T role="rowSub">{active ? '−' : '+'}</T> : null}
                </View>
                {r.share != null ? meter(r.share) : null}
              </View>
            )
            return (
              <View key={j}>
                {action ? (
                  <Pressable
                    accessibilityRole={r.address ? 'button' : 'link'}
                    accessibilityState={r.address ? { expanded: active } : undefined}
                    onPress={() => {
                      if (r.mint) router.push({ pathname: '/token/[ref]', params: { ref: r.mint } })
                      else if (r.href) void Linking.openURL(r.href)
                      else toggle(active ? '' : (r.address ?? ''))
                    }}
                  >
                    {details}
                  </Pressable>
                ) : (
                  details
                )}
                {active && r.address ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <T role="monoSm" selectable style={{ flex: 1 }}>
                      {r.address}
                    </T>
                    <CopyButton text={r.address} label="Copy address" />
                  </View>
                ) : null}
              </View>
            )
          })}
          {item.retry ? <TextButton onPress={item.retry}>Retry</TextButton> : null}
          {item.credit ? (
            <View>
              <PriceCredit at={item.credit.at} locale={locale} stale={item.credit.stale} />
              {item.credit.chain ? <TerminalCredit at={item.credit.at} locale={locale} /> : null}
            </View>
          ) : null}
        </View>
      ))}
    </View>
  )
}
