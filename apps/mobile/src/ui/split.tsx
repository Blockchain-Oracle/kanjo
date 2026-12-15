import {
  createSplitBills,
  saveSplit,
  sayProblem,
  splitMessage,
  splitProblem,
  useSplit,
  type SplitDraft,
} from '@kanjo/api-client'
import {
  amountEntry,
  amountParts,
  blankDraft,
  fiatMinorToUsdcBase,
  formatUnits,
  money,
  newSplit,
  requestMinor,
  splitTotal,
  timeOnly,
  type Split,
} from '@kanjo/domain'
import { router } from 'expo-router'
import { useRef, useState, type ComponentRef } from 'react'
import { Pressable, TextInput, View } from 'react-native'
import Svg, { Circle } from 'react-native-svg'

import { api } from '@/lib/api'
import { billStore, splits, useSplits } from '@/lib/bills'
import { LOCALE } from '@/lib/prefs'
import { billUrl, canShare, shareText } from '@/lib/share'
import { useEmber } from '@/lib/theme'

import type { useEntry } from './bill'
import { Icon } from './marks'
import { Button, Chip, ClusterChip, Facts, IconButton, Moment, Row, Spread, Switch } from './parts'
import { Screen } from './screen'
import { Sheet, afterSheet } from './sheet'
import { FACE, T } from './text'

/** The first letter of a name, or the friend's number until they have one. */
const initial = (name: string, index: number) =>
  /^Friend \d+$/.test(name) ? String(index + 1) : ([...name.trim()][0]?.toUpperCase() ?? String(index + 1))

function Person({ text, on, size = 40, ring }: { text: string; on: boolean; size?: number; ring?: string }) {
  const p = useEmber()
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: 999,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: on ? p.ember : p.inset,
        borderWidth: ring ? 3 : 0,
        borderColor: ring,
      }}
    >
      <T style={{ fontFamily: FACE[600], fontSize: 14, color: on ? p.emberInk : p.fg }}>{text}</T>
    </View>
  )
}

/** One person's amount. Equal until it is typed over; emptied, it is equal again. */
function ShareInput({
  minor,
  fixed,
  show,
  label,
  disabled,
  onChange,
}: {
  minor: bigint
  /** Typed by hand, so tapping it again edits that amount. */
  fixed: boolean
  show: (minor: bigint) => string
  label: string
  disabled: boolean
  onChange: (minor: bigint | null) => void
}) {
  const p = useEmber()
  /** What is being typed; null while the field only shows its amount. */
  const [text, setText] = useState<string | null>(null)
  return (
    <TextInput
      accessibilityLabel={label}
      accessibilityHint="Type a different amount"
      keyboardType="decimal-pad"
      returnKeyType="done"
      editable={!disabled}
      value={text ?? show(minor)}
      placeholder={show(minor)}
      placeholderTextColor={p.fg3}
      selectTextOnFocus
      onFocus={() => setText(fixed ? formatUnits(minor, 2) : '')}
      onBlur={() => setText(null)}
      onChangeText={(next) => {
        if (!amountEntry.test(next)) return
        setText(next)
        onChange(next ? requestMinor(next) : null)
      }}
      style={{
        minWidth: 92,
        minHeight: 44,
        paddingVertical: 0,
        paddingHorizontal: 12,
        borderRadius: 12,
        backgroundColor: p.inset,
        borderWidth: 1.5,
        borderColor: text == null ? 'transparent' : p.fg,
        color: p.fg,
        textAlign: 'right',
        fontSize: 15,
        fontFamily: FACE[500],
        fontVariant: ['tabular-nums'],
        letterSpacing: 0.29,
      }}
    />
  )
}

/** How many people share the bill, on the Get paid page: off, or 2 to 10 with you among them. */
export function SplitStepper({ split, disabled }: { split: SplitDraft; disabled: boolean }) {
  const p = useEmber()
  const button = (glyph: 'minus' | 'plus', label: string, off: boolean, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off }}
      disabled={off}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 38,
        height: 38,
        borderRadius: 999,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? p.state : p.inset,
        opacity: off ? 0.45 : 1,
      })}
    >
      <Icon name={glyph} size={18} />
    </Pressable>
  )
  const friends = split.friends.length
  return (
    <Spread style={{ minHeight: 52 }}>
      <View style={{ flex: 1 }}>
        <T role="rowTitle">Split the bill</T>
        <T role="rowSub" accessibilityLiveRegion="polite">
          {split.on
            ? (split.me ? 'You and ' : '') + friends + (friends === 1 ? ' friend' : ' friends')
            : 'Divide it with friends'}
        </T>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {button('minus', split.least ? 'Stop splitting' : 'One person fewer', disabled || !split.on, split.fewer)}
        <T role="title" tnum style={{ width: 46, textAlign: 'center' }} tone={split.on ? undefined : 'fg3'}>
          {split.on ? split.count : 'Off'}
        </T>
        {button('plus', split.on ? 'One more person' : 'Split this bill', disabled || split.full, split.add)}
      </View>
    </Spread>
  )
}

/** Who shares the bill, and what each pays: a drawer over Get paid. Creates one link per friend. */
export function SplitSheet({
  open,
  onClose,
  split,
  b,
  total,
}: {
  open: boolean
  onClose: () => void
  split: SplitDraft
  b: ReturnType<typeof useEntry>
  total: bigint
}) {
  const p = useEmber()
  const names = useRef<(ComponentRef<typeof TextInput> | null)[]>([])
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  const { currency, label } = b.draft
  const show = (minor: bigint | number) => money(Number(minor) / 100, currency, LOCALE)
  const links = split.friends.length
  const problem = splitProblem(split, show) || (b.quote ? failed : b.message)
  async function create() {
    if (busy || !b.address) return
    setBusy(true)
    setFailed('')
    const made = newSplit(
      { cluster: b.cluster, address: b.address, currency, label: label.trim() },
      split.mine,
      split.friends,
    )
    saveSplit(splits, made)
    try {
      await createSplitBills(api, splits, made.id)
    } catch (error) {
      // Whatever was created is saved, and the next screen offers the rest. With none, stay here and say why.
      if (!splits.get().some((s) => s.id === made.id && s.people.some((person) => person.bill))) {
        splits.set(splits.get().filter((s) => s.id !== made.id))
        setFailed(sayProblem(error, 'Couldn’t create the links. Try again.'))
        setBusy(false)
        return
      }
    }
    const store = billStore(b.cluster, 'request')
    store.set({ ...blankDraft(currency), last: store.get().last })
    onClose()
    afterSheet(() => {
      setBusy(false)
      split.clear()
      router.push({ pathname: '/split/[id]', params: { id: made.id } })
    })
  }
  return (
    <Sheet open={open} locked={busy} onClose={onClose} title={'Split ' + show(total)}>
      <View style={{ gap: 14 }}>
        <View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 62 }}>
            <Person text={b.address?.slice(0, 2).toUpperCase() ?? ''} on={split.me} />
            <View style={{ flex: 1 }}>
              <T role="rowTitle">You</T>
              <T role="rowSub">
                {split.me ? (split.least ? 'Needs two people' : 'Your own share') : 'Not sharing the cost'}
              </T>
            </View>
            {split.me ? (
              <ShareInput
                minor={split.mine}
                fixed={split.mineFixed}
                show={show}
                label="Your share"
                disabled={busy}
                onChange={(minor) => split.setShare('me', minor)}
              />
            ) : null}
            <Switch
              on={split.me}
              label="Count me in"
              disabled={busy || (split.me && split.least)}
              onChange={split.setMe}
            />
          </View>
          {split.friends.map((friend, i) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 62 }}>
              <Person text={initial(friend.typed, i)} on={false} />
              <TextInput
                ref={(field) => {
                  names.current[i] = field
                }}
                accessibilityLabel={'Name of friend ' + (i + 1)}
                placeholder="Add a name"
                placeholderTextColor={p.fg3}
                value={friend.typed}
                maxLength={24}
                editable={!busy}
                autoCapitalize="words"
                autoCorrect={false}
                returnKeyType={i + 1 < links ? 'next' : 'done'}
                submitBehavior={i + 1 < links ? 'submit' : 'blurAndSubmit'}
                onSubmitEditing={() => names.current[i + 1]?.focus()}
                onChangeText={(name) => split.rename(i, name)}
                style={{
                  flex: 1,
                  minHeight: 48,
                  padding: 0,
                  color: p.fg,
                  fontSize: 15,
                  fontFamily: FACE[500],
                  letterSpacing: 0.29,
                }}
              />
              <ShareInput
                minor={friend.minor}
                fixed={friend.fixed}
                show={show}
                label={'Share of ' + friend.name}
                disabled={busy}
                onChange={(minor) => split.setShare(i, minor)}
              />
              {split.least ? (
                <View style={{ width: 45 }} />
              ) : (
                <IconButton
                  glyph="minus"
                  size={18}
                  label={'Remove ' + friend.name}
                  onPress={() => {
                    if (!busy) split.remove(i)
                  }}
                  // As wide as the switch on your own row, so every amount ends on the same line.
                  style={{ width: 45 }}
                />
              )}
            </View>
          ))}
          {split.full ? null : (
            <Row glyph="plus" title="Add a friend" onPress={split.add} disabled={busy} end={<></>} />
          )}
        </View>
        <Facts
          rows={[
            { label: 'You collect', value: show(split.collect) },
            { label: 'Paid into', value: b.destination },
            {
              label: 'You get about',
              value:
                b.quote && b.rate && split.collect > 0n
                  ? formatUnits(fiatMinorToUsdcBase(split.collect, currency, b.rate), 6) + ' USDC'
                  : 'Waiting for a rate',
            },
            { label: 'Links work for', value: '15 minutes' },
          ]}
        />
        <View style={{ gap: 10 }}>
          {problem ? (
            <T role="bodySm" accessibilityRole="alert">
              {problem}
            </T>
          ) : null}
          <Button busy={busy} disabled={!b.quote || !split.ready} onPress={() => void create()}>
            {'Create ' + links + (links === 1 ? ' link' : ' links')}
          </Button>
          <T role="rowSub" style={{ textAlign: 'center' }}>
            Names only go in the message you share.
          </T>
        </View>
      </View>
    </Sheet>
  )
}

/** On a bill that belongs to a split: the way back to everyone else's share. */
export function PartOfSplit({ split }: { split: Split }) {
  return (
    <Row
      glyph="users-three"
      title="Part of a split"
      sub={[split.label, money(splitTotal(split) / 100, split.currency, LOCALE) + ' in all']
        .filter(Boolean)
        .join(' · ')}
      onPress={() => router.dismissTo({ pathname: '/split/[id]', params: { id: split.id } })}
    />
  )
}

/** The figure inside the ring, with raised cents, sized so a long amount stays inside it. */
function RingAmount({ minor, currency }: { minor: number; currency: Split['currency'] }) {
  const parts = amountParts(minor / 100, { currency, locale: LOCALE })
  const whole = parts.symbol + parts.whole
  const size = Math.min(32, Math.floor(138 / (whole.length * 0.56 + parts.decimals.length * 0.34)))
  const text = (value: string, at: number, top = 0) => (
    <T
      role="title"
      tnum
      style={{ fontSize: at, lineHeight: Math.ceil(at * 1.12), letterSpacing: -0.04 * at, marginTop: top }}
    >
      {value}
    </T>
  )
  return (
    <View accessible accessibilityLabel={parts.label} style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
      {text(whole, size)}
      {parts.decimals ? text(parts.decimals, size * 0.61, size * 0.05) : null}
    </View>
  )
}

const RING = 194
const STROKE = 8

function SplitRing({
  people,
  share,
  children,
}: {
  people: { name: string; paid: boolean; index: number }[]
  share: number
  children: React.ReactNode
}) {
  const p = useEmber()
  const r = (RING - STROKE) / 2
  const length = 2 * Math.PI * r
  // Paid people sit along the filled part of the ring.
  const order = [...people].sort((a, b) => Number(b.paid) - Number(a.paid))
  return (
    <View style={{ alignSelf: 'center', width: RING, height: RING, marginVertical: 22 }}>
      <Svg width={RING} height={RING} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle
          cx={RING / 2}
          cy={RING / 2}
          r={r}
          stroke={p.fg3}
          strokeOpacity={0.35}
          strokeWidth={STROKE}
          fill="none"
        />
        <Circle
          cx={RING / 2}
          cy={RING / 2}
          r={r}
          stroke={p.ember}
          strokeWidth={STROKE}
          fill="none"
          strokeDasharray={[length * share, length]}
        />
      </Svg>
      <View style={{ position: 'absolute', inset: 22, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
        {children}
      </View>
      {order.map((person, i) => {
        const angle = ((i + 0.5) / order.length) * 2 * Math.PI
        return (
          <View
            key={person.index}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{
              position: 'absolute',
              left: RING / 2 + r * Math.sin(angle) - 19,
              top: RING / 2 - r * Math.cos(angle) - 19,
            }}
          >
            <Person text={initial(person.name, person.index)} on={person.paid} size={38} ring={p.surface} />
          </View>
        )
      })}
    </View>
  )
}

export function SplitGroup({ id }: { id: string }) {
  const split = useSplits().find((s) => s.id === id)
  const s = useSplit(api, splits, split)
  if (!split)
    return (
      <Screen
        kind="pushed"
        title=""
        dock={
          <>
            <Button href="/activity">See your bills</Button>
            <Button kind="plain" onPress={() => router.dismissTo('/get-paid?side=friend')}>
              Get paid
            </Button>
          </>
        }
      >
        <Moment glyph="receipt" title="Split not found">
          Splits are kept on the phone that made them. Each friend’s bill is still in Activity.
        </Moment>
      </Screen>
    )
  const show = (minor: number | bigint) => money(Number(minor) / 100, split.currency, LOCALE)
  const share = (people: typeof s.people) => shareText(splitMessage(split, people, show, billUrl))
  const [only] = s.open
  const [lost] = s.missing
  return (
    <Screen
      kind="pushed"
      title=""
      prices
      actions={<ClusterChip cluster={split.cluster} short />}
      dock={
        s.done ? (
          <Button onPress={() => router.replace('/')}>Go to Home</Button>
        ) : s.open.length || s.missing.length ? (
          <>
            {s.open.length && canShare ? (
              <Button onPress={() => share(s.open)}>
                {s.open.length === 1 && only
                  ? 'Share ' + only.name + '’s link'
                  : 'Share ' + (s.open.length === 2 ? 'both' : 'all ' + s.open.length) + ' in one message'}
              </Button>
            ) : null}
            {s.missing.length ? (
              <Button
                kind={s.open.length && canShare ? 'plain' : 'primary'}
                busy={s.busy}
                onPress={() => void s.renew()}
              >
                {s.missing.length === 1 && lost
                  ? 'Create a new link for ' + lost.name
                  : 'Create ' + s.missing.length + ' new links'}
              </Button>
            ) : null}
          </>
        ) : undefined
      }
    >
      <View style={{ gap: 8 }}>
        <T role="page" accessibilityRole="header">
          {s.done ? 'Everyone paid' : split.label || 'Split bill'}
        </T>
        <SplitRing people={s.people} share={s.totalMinor ? s.paidMinor / s.totalMinor : 0}>
          <RingAmount minor={s.paidMinor} currency={split.currency} />
          <T role="rowSub" tnum style={{ textAlign: 'center' }}>
            {'of ' + show(s.totalMinor) + '\n' + s.paid + ' of ' + s.people.length + ' paid'}
          </T>
        </SplitRing>
        <View>
          {s.people.map((person) => (
            <Row
              key={person.index}
              lead={<Person text={initial(person.name, person.index)} on={person.paid} />}
              title={person.name}
              sub={person.paid ? 'See receipt' : person.text}
              label={person.name + ', ' + show(Number(person.minor)) + ', ' + person.text}
              onPress={
                person.needsLink
                  ? () => void s.renew(person.index)
                  : () => router.push({ pathname: '/r/[id]', params: { id: person.bill ?? '' } })
              }
              disabled={s.busy}
              end={
                person.paid ? (
                  <Chip tone="paid" glyph="check">
                    Paid
                  </Chip>
                ) : (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                    <T role="rowTitle" tnum>
                      {show(Number(person.minor))}
                    </T>
                    {person.open && canShare ? (
                      <IconButton
                        glyph="share-network"
                        label={'Share ' + person.name + '’s link'}
                        onPress={() => share([person])}
                        style={{ marginRight: -10 }}
                      />
                    ) : canShare ? (
                      // Keeps every amount on the same line when one row has no link to share.
                      <View style={{ width: 34 }} />
                    ) : null}
                  </View>
                )
              }
            />
          ))}
        </View>
        <Facts
          rows={[
            { label: 'Whole bill', value: show(splitTotal(split)) },
            ...(split.mine === '0' ? [] : [{ label: 'Your share', value: show(Number(split.mine)) }]),
            ...(s.until ? [{ label: 'Links work until', value: timeOnly(s.until, LOCALE) }] : []),
          ]}
        />
        {s.problem ? (
          <T role="bodySm" accessibilityRole="alert">
            {s.problem}
          </T>
        ) : null}
      </View>
    </Screen>
  )
}
