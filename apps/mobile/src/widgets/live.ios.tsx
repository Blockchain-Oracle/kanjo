import { useEffect, useState, type ReactNode } from 'react'
import { Alert, AppState, Linking } from 'react-native'
import { useQuery } from '@tanstack/react-query'
import { parseResponse, type Bill } from '@kanjo/api-client'
import { CLUSTERS, timeOnly, usdcAmount } from '@kanjo/domain'
import { api } from '@/lib/api'
import { LOCALE, prefs, usePrefs } from '@/lib/prefs'
import { stored } from '@/lib/stored'
import { useAlertWallet } from '@/lib/alerts'
import { Icon } from '@/ui/marks'
import { Spread, TextButton } from '@/ui/parts'
import { T } from '@/ui/text'
import { settings, useWidgetSettings } from './snapshot'
import Waiting, { type WaitingState } from './Waiting.ios'

type Tracking = { id: string; instance: string; wallet: string; cluster: Bill['cluster'] }
const tracking = stored<Tracking | null>(
  'kanjo.live-request',
  () => null,
  (v) => {
    const t = v as Tracking
    return t?.id && t.instance && t.wallet && (t.cluster === 'mainnet' || t.cluster === 'devnet') ? t : null
  },
)
const registered = stored<string>(
  'kanjo.live-registered',
  () => '',
  (v) => (typeof v === 'string' ? v : null),
)
const useTracking = tracking.use
const useRegistered = registered.use
const find = (t: Tracking) => Waiting.getInstances().find((a) => a.getId() === t.instance)
function content(bill: Bill, at: number): WaitingState {
  const paid = bill.status === 'paid' && !!bill.receiptId
  const amount = !prefs.get().hidden && settings.get().lockValue ? usdcAmount(bill.usdcBase) : ''
  const status = paid
    ? 'Payment received'
    : bill.status === 'cancelled'
      ? 'Bill cancelled'
      : bill.status === 'expired'
        ? 'Bill expired'
        : bill.status === 'open'
          ? 'Waiting for payment'
          : 'Checking payment'
  return {
    settled: paid,
    status,
    amount,
    network: CLUSTERS[bill.cluster].label,
    detail: paid ? 'Open receipt' : 'Checked ' + timeOnly(new Date(at), LOCALE),
  }
}
const until = (b: Bill, at: number) => new Date(Math.min(at + 90000, Date.parse(b.expiresAt)))
function forget(t: Tracking) {
  if (tracking.get()?.instance === t.instance) {
    tracking.set(null)
    registered.set('')
  }
  void api.v1.alerts.untrack.$post({ json: t }).catch(() => undefined)
}
async function finish(t: Tracking, final?: WaitingState) {
  const activity = find(t)
  if (activity) await activity.end(final ? 'default' : 'immediate', final ? { ...final, amount: '' } : undefined)
  forget(t)
}
/** The bill's rate line, with tracking on the Lock Screen at its end. */
export function TrackRequest({ bill, children }: { bill: Bill; children: ReactNode }) {
  const wallet = useAlertWallet(),
    current = useTracking(),
    remote = useRegistered()
  const [busy, setBusy] = useState(false)
  const matches = current?.id === bill.id && current.cluster === bill.cluster && wallet === current.wallet
  async function start() {
    if (busy || !wallet) return
    setBusy(true)
    try {
      if (current) await finish(current)
      if (
        matches ||
        wallet !== prefs.get().active ||
        bill.cluster !== prefs.get().cluster ||
        Date.parse(bill.expiresAt) <= Date.now()
      )
        return
      const instance = Waiting.start(
        content(bill, Date.now()),
        'kanjo:///r/' + encodeURIComponent(bill.id),
        until(bill, Date.now()),
      )
      settings.set((v) => ({ ...v, live: true }))
      tracking.set({ id: bill.id, wallet, cluster: bill.cluster, instance: instance.getId() })
    } catch {
      Alert.alert(
        'Live Activity unavailable',
        'Check Live Activities in iOS Settings. You can always reopen this request in Kanjo.',
        [{ text: 'Close' }, { text: 'Settings', onPress: () => void Linking.openSettings() }],
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Spread>
        {children}
        <TextButton
          label={matches ? 'Stop tracking on the Lock Screen' : 'Track on Lock Screen'}
          onPress={() => void start()}
          style={{ minHeight: 32, paddingVertical: 4, paddingRight: 0 }}
        >
          <T role="label" tone="fg">
            {matches ? 'Stop tracking' : 'Lock Screen'}
          </T>
          <Icon name="clock" size={18} />
        </TextButton>
      </Spread>
      {matches && current && remote !== current.instance ? (
        <T role="rowSub">Open Kanjo to refresh payment status. Background updates are unavailable.</T>
      ) : null}
    </>
  )
}
export function LiveMonitor() {
  const t = useTracking()
  const { live, lockValue } = useWidgetSettings(),
    { hidden, cluster } = usePrefs()
  const wallet = useAlertWallet()
  const enabled = !!(t && live && wallet === t.wallet && cluster === t.cluster)
  const id = t?.id ?? ''
  const q = useQuery({
    queryKey: ['request', id],
    enabled,
    queryFn: () => parseResponse(api.v1.requests[':id'].$get({ param: { id } })),
    refetchInterval: 12000,
    refetchOnWindowFocus: 'always',
    retry: 1,
  })
  useEffect(() => {
    if (!t) return
    if (!enabled) {
      void finish(t).catch(() => undefined)
      return
    }
    const a = find(t)
    if (!a) {
      forget(t)
      return
    }
    let disposed = false
    const enroll = async (token: string | null) => {
      if (!token || disposed) return
      try {
        const result = await parseResponse(api.v1.alerts.live.$post({ json: { ...t, token } }))
        if (tracking.get()?.instance !== t.instance) forget(t)
        else if (!disposed) registered.set(result.registered ? t.instance : '')
      } catch {
        if (!disposed) registered.set('')
      }
    }
    const refresh = () => {
      if (!find(t)) {
        forget(t)
        return
      }
      void a
        .getPushToken()
        .then(enroll)
        .catch(() => undefined)
    }
    const listener = a.addPushTokenListener((event) => {
      if (event.activityId === t.instance) void enroll(event.pushToken)
    })
    const sub = AppState.addEventListener('change', (v) => {
      if (v === 'active') refresh()
    })
    refresh()
    return () => {
      disposed = true
      listener.remove()
      sub.remove()
    }
  }, [enabled, t])
  useEffect(() => {
    if (!t || !enabled) return
    const b = q.data
    const a = find(t)
    if (!a) {
      forget(t)
      return
    }
    if (!b || b.id !== id || b.cluster !== cluster || q.isError) {
      if (hidden || !lockValue)
        void a
          .update(
            {
              network: CLUSTERS[cluster].label,
              amount: '',
              status: 'Open to check payment',
              detail: 'Kanjo',
              settled: false,
            },
            new Date(),
          )
          .catch(() => undefined)
      return
    }
    const state = content(b, q.dataUpdatedAt)
    if (state.settled || b.status === 'cancelled' || b.status === 'expired')
      void finish(t, state).catch(() => undefined)
    else void a.update(state, until(b, q.dataUpdatedAt)).catch(() => undefined)
  }, [t, enabled, hidden, lockValue, id, cluster, q.data, q.dataUpdatedAt, q.isError])
  return null
}
