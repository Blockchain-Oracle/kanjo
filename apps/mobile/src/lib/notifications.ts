import { parseResponse } from '@kanjo/api-client'
import Constants from 'expo-constants'
import { AndroidImportance, AndroidNotificationVisibility } from 'expo-notifications'
import * as Notifications from 'expo-notifications'
import { router, useRootNavigationState } from 'expo-router'
import * as SecureStore from 'expo-secure-store'
import { useEffect, useState, useCallback } from 'react'
import { AppState, Platform, Linking } from 'react-native'
import { api } from './api'
import { useAlertWallet } from './alerts'
import { prefs, usePrefs } from './prefs'
import { isSignedIn } from './session'

const name = 'kanjo.alerts.registration'
type Topic = 'markets' | 'payments' | 'digest'
type Topics = Record<Topic, boolean>
type Registration = { wallet: string; token: string; topics?: Topics }
const none: Topics = { markets: false, payments: false, digest: false }
const selections = (saved: Registration | null, wallet: string): Topics =>
  saved?.wallet === wallet ? (saved.topics ?? { ...none, markets: true }) : none
const listeners = new Set<() => void>()
function notify() {
  listeners.forEach((f) => f())
}
async function registration() {
  const value = await SecureStore.getItemAsync(name)
  if (!value) return null
  const data = JSON.parse(value) as Registration
  return typeof data.wallet === 'string' && typeof data.token === 'string' ? data : null
}
let queue = Promise.resolve()
function run(action: () => Promise<void>) {
  const next = queue.then(action)
  queue = next.catch(() => undefined)
  return next
}
async function unregister(saved: Registration) {
  await parseResponse(api.v1.alerts.unregister.$post({ json: saved }))
  await SecureStore.deleteItemAsync(name)
  notify()
}
export function stopPush(wallet: string) {
  return run(async () => {
    const saved = await registration()
    if (saved && saved.wallet === wallet) await unregister(saved)
  })
}
async function configure() {
  if (Platform.OS === 'android')
    await Notifications.setNotificationChannelAsync('alerts', {
      name: 'Alerts',
      importance: AndroidImportance.HIGH,
      lockscreenVisibility: AndroidNotificationVisibility.PRIVATE,
    })
  await Notifications.setNotificationCategoryAsync('swap', [
    { identifier: 'swap', buttonTitle: 'Review swap', options: { isAuthenticationRequired: true, opensAppToForeground: true } },
  ])
}
async function permission() {
  if (!(await Notifications.getPermissionsAsync()).granted) return false
  if (Platform.OS === 'android' && (await Notifications.getNotificationChannelAsync('alerts'))?.importance === AndroidImportance.NONE)
    return false
  return true
}
async function register(wallet: string, devicePushToken?: Notifications.DevicePushToken, options?: Topics) {
  const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId
  if (!projectId || !wallet || !isSignedIn(wallet)) throw new Error('Unavailable')
  const saved = await registration()
  const topics = options ?? selections(saved, wallet)
  if (!Object.values(topics).some(Boolean)) {
    if (saved?.wallet === wallet) await unregister(saved)
    return
  }
  const token = (await Notifications.getExpoPushTokenAsync({ projectId, devicePushToken })).data
  if (prefs.get().active !== wallet || !isSignedIn(wallet)) throw new Error('Wallet changed')
  if (saved && saved.token !== token && isSignedIn(saved.wallet)) await unregister(saved)
  await parseResponse(
    api.v1.alerts.register.$post({
      json: {
        wallet,
        token,
        ...topics,
        network: prefs.get().cluster,
        utcOffset: -new Date().getTimezoneOffset(),
        platform: Platform.OS === 'android' ? 'android' : 'ios',
      },
    }),
  )
  await SecureStore.setItemAsync(name, JSON.stringify({ wallet, token, topics }), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  })
  notify()
}
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldPlaySound: false, shouldSetBadge: false, shouldShowList: true, shouldShowBanner: true }),
})
export function NotificationLinks() {
  const mounted = !!useRootNavigationState()?.key
  const wallet = useAlertWallet()
  const { cluster } = usePrefs()
  useEffect(() => {
    if (!mounted) return
    let seen = ''
    const handle = (response: Notifications.NotificationResponse | null) => {
      if (!response) return
      const req = response.notification.request
      const notice = req.content.data?.noticeId
      if (typeof notice === 'string' && /^[a-f0-9-]{36}$/i.test(notice) && seen !== req.identifier) {
        seen = req.identifier
        Notifications.clearLastNotificationResponse()
        const active = prefs.get().active
        if (!active || !isSignedIn(active)) {
          router.push('/activity')
          return
        }
        void parseResponse(api.v1.alerts.notice.$get({ query: { id: notice, wallet: active } }))
          .then((n) => {
            if (prefs.get().active !== active || !isSignedIn(active)) return
            if (n.request) router.push({ pathname: '/r/[id]', params: { id: n.request } })
            else router.push('/activity')
          })
          .catch(() => router.push('/activity'))
        return
      }
      const event = req.content.data?.eventId
      if (typeof event !== 'string' || !/^[a-f0-9-]{36}$/i.test(event) || seen === req.identifier) return
      seen = req.identifier
      Notifications.clearLastNotificationResponse()
      // Resolve the event inside the signed-in wallet before offering a quote. Never trust amounts or mints from a push.
      router.push({ pathname: '/alerts', params: { event, ...(response.actionIdentifier === 'swap' ? { review: '1' } : {}) } })
    }
    const sub = Notifications.addNotificationResponseReceivedListener(handle)
    handle(Notifications.getLastNotificationResponse())
    return () => sub.remove()
  }, [mounted])
  useEffect(() => {
    const sync = (devicePushToken?: Notifications.DevicePushToken) =>
      void run(async () => {
        const saved = await registration()
        if (!saved) return
        if (saved.wallet !== wallet) {
          if (isSignedIn(saved.wallet)) await unregister(saved)
          return
        }
        await configure()
        if (await permission()) await register(wallet, devicePushToken)
        else await unregister(saved)
      }).catch(() => undefined)
    sync()
    const subscription = Notifications.addPushTokenListener(sync)
    return () => subscription.remove()
  }, [wallet, cluster])
  return null
}

export function usePush(wallet: string, topic: Topic = 'markets') {
  const [state, set] = useState<'off' | 'on' | 'settings' | 'busy' | 'error'>('off')
  const refresh = useCallback(async () => {
    const saved = await registration()
    const os = await Notifications.getPermissionsAsync()
    const allowed = await permission()
    set(
      allowed && selections(saved, wallet)[topic]
        ? 'on'
        : !allowed && (!os.canAskAgain || os.granted || os.status === 'denied')
          ? 'settings'
          : 'off',
    )
  }, [wallet, topic])
  useEffect(() => {
    const check = () => void refresh().catch(() => set('error'))
    check()
    listeners.add(check)
    const change = AppState.addEventListener('change', (s) => {
      if (s === 'active') check()
    })
    return () => {
      listeners.delete(check)
      change.remove()
    }
  }, [refresh])
  async function toggle() {
    try {
      if (state === 'settings') {
        await Linking.openSettings()
        return
      }
      if (state === 'busy') return
      set('busy')
      await run(async () => {
        await configure()
        if (!(await permission()))
          await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } })
        if (await permission()) {
          const current = selections(await registration(), wallet)
          await register(wallet, undefined, { ...current, [topic]: state !== 'on' })
        }
      })
      await refresh()
    } catch {
      set('error')
    }
  }
  return {
    state,
    toggle,
    label: {
      off: 'Turn on notifications',
      on: 'Turn off notifications',
      error: 'Retry notifications',
      busy: 'Checking notifications…',
      settings: 'Open notification settings',
    }[state],
  }
}
