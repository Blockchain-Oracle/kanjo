import { billKey } from '@kanjo/domain'
import { requireOptionalNativeModule } from 'expo'
import * as Clipboard from 'expo-clipboard'
import { useFocusEffect } from 'expo-router'
import { useCallback, useRef, useState, type ReactNode } from 'react'
import { AppState, View, Pressable, Linking, Platform, Alert } from 'react-native'
import { usePrefs } from '@/lib/prefs'
import { APP_ORIGIN } from '@/lib/config'
import { readTap, writeCounter, TapIssue, type VerifiedSticker } from '@/lib/tap'
import { useEmber } from '@/lib/theme'
import { T } from './text'
import { Button, Inset, Row, Segments } from './parts'
import { Icon, type IconName } from './marks'
import { QR } from './qr'

const android = Platform.OS === 'android'
type Share = 'QR' | 'Link' | 'Tap'
type Status = 'starting' | 'ready' | 'off' | 'unsupported' | 'unavailable' | 'invalid'
type Presenter = {
  present: (key: string, url: string, ms: number) => Promise<Status>
  stop: (key: string) => Promise<void>
}
const presenter = android ? requireOptionalNativeModule<Presenter>('KanjoPresenter') : null
const prompts: Record<Status, string> = {
  starting: 'Checking NFC…',
  ready:
    'Keep this screen open. Hold the backs of the phones together. The other person reviews and approves the payment on their phone.',
  off: 'NFC is off. Turn it on in Settings or use the QR code.',
  unsupported: 'This phone can’t present a request by NFC. Use the QR code or share the link.',
  unavailable: 'Couldn’t present the link. Try again or use the QR code.',
  invalid: 'Tap requires a live Kanjo request link. Use the QR code in this preview.',
}
export function ShareRequest({ url, label, expiresAt }: { url: string; label: string; expiresAt: string }) {
  const { tapToPay } = usePrefs()
  const [tab, setTab] = useState<Share>(android && tapToPay ? 'Tap' : 'QR')
  const [copied, setCopied] = useState(false)
  const [status, setStatus] = useState<Status>('starting')
  const [retry, setRetry] = useState(0)
  const p = useEmber()
  useFocusEffect(
    useCallback(() => {
      if (!android || tab !== 'Tap') return
      let active = true
      let key = ''
      function stop() {
        if (presenter && key) void presenter.stop(key).catch(() => undefined)
        key = ''
      }
      function start() {
        stop()
        setStatus('starting')
        if (!presenter) {
          setStatus('unsupported')
          return
        }
        if (!url.startsWith(APP_ORIGIN + '/r/')) {
          setStatus('invalid')
          return
        }
        const operation = String(retry) + '-' + billKey()
        key = operation
        void presenter
          .present(key, url, Date.parse(expiresAt) - Date.now())
          .then((result) => {
            if (active && operation === key) setStatus(result)
            else void presenter?.stop(operation).catch(() => undefined)
          })
          .catch(() => {
            if (active && operation === key) setStatus('unavailable')
          })
      }
      if (AppState.currentState === 'active') start()
      const subscription = AppState.addEventListener('change', (s) => {
        if (s === 'active') start()
        else stop()
      })
      return () => {
        active = false
        subscription.remove()
        stop()
      }
    }, [tab, url, expiresAt, retry]),
  )
  return (
    <>
      <Segments
        items={android ? ['QR', 'Link', 'Tap'] : ['QR', 'Link']}
        selected={tab}
        onChange={(next) => {
          setTab(next as Share)
          if (next === 'Tap') setRetry((i) => i + 1)
        }}
      />
      {tab === 'QR' ? (
        <QR url={url} label={label} />
      ) : tab === 'Link' ? (
        <Inset style={{ paddingVertical: 6 }}>
          <Row
            inset
            glyph="link"
            title={copied ? 'Copied' : 'Copy link'}
            sub={url.replace(/^https?:\/\//, '')}
            subLines={1}
            label="Copy link"
            end={<Icon name={copied ? 'check' : 'copy'} size={18} />}
            onPress={() => void Clipboard.setStringAsync(url).then(() => setCopied(true))}
          />
        </Inset>
      ) : (
        <View style={{ alignItems: 'center', gap: 12, paddingVertical: 10 }}>
          <Icon name="contactless-payment" size={56} color={status === 'ready' ? p.ember : p.fg} />
          <T role="title">{status === 'ready' ? 'Ready to tap' : status === 'starting' ? 'Tap' : 'Tap unavailable'}</T>
          <T role="bodySm" tone="fg2" style={{ textAlign: 'center' }} accessibilityLiveRegion="polite">
            {prompts[status]}
          </T>
          {status === 'off' && (
            <Button
              kind="secondary"
              onPress={() =>
                void Linking.sendIntent('android.settings.NFC_SETTINGS').catch(() => setStatus('unavailable'))
              }
            >
              NFC settings
            </Button>
          )}
          {status !== 'starting' && (
            <Button kind="secondary" onPress={() => setTab('QR')}>
              {status === 'ready' ? 'Stop and show QR' : 'Show QR code'}
            </Button>
          )}
        </View>
      )}
    </>
  )
}
function useTap() {
  const current = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [off, setOff] = useState(false)
  const cancel = useCallback(() => {
    current.current?.abort()
  }, [])
  useFocusEffect(
    useCallback(() => {
      setBusy(false)
      const app = AppState.addEventListener('change', (s) => {
        if (s === 'background') cancel()
      })
      return () => {
        app.remove()
        cancel()
        current.current = null
      }
    }, [cancel]),
  )
  async function start<T>(execute: (signal: AbortSignal) => Promise<T>, done: (value: T) => void) {
    if (current.current) return
    const controller = new AbortController()
    current.current = controller
    setBusy(true)
    setMessage('')
    setOff(false)
    try {
      const result = await execute(controller.signal)
      if (current.current === controller && !controller.signal.aborted) done(result)
    } catch (error) {
      if (current.current === controller) {
        const copy = error instanceof TapIssue ? error.message : 'Couldn’t read the NFC tag. Try again.'
        setMessage(copy)
        setOff(android && copy.startsWith('NFC is off'))
      }
    } finally {
      if (current.current === controller) {
        current.current = null
        setBusy(false)
      }
    }
  }
  const settings = off ? (
    <Button
      kind="secondary"
      onPress={() =>
        void Linking.sendIntent('android.settings.NFC_SETTINGS').catch(() =>
          setMessage('Open NFC settings on your phone and turn on NFC.'),
        )
      }
    >
      NFC settings
    </Button>
  ) : null
  return { busy, message, setMessage, cancel, start, settings }
}
export function ScanAction({
  glyph,
  camera,
  disabled,
  onPress,
  children,
}: {
  glyph: IconName
  camera: boolean
  disabled: boolean
  onPress: () => void
  children: string
}) {
  const p = useEmber()
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        alignItems: 'center',
        gap: 8,
        opacity: disabled ? 0.55 : pressed ? 0.75 : 1,
      })}
    >
      <View
        style={{
          width: 54,
          height: 54,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 27,
          backgroundColor: camera ? '#30302e' : p.inset,
        }}
      >
        <Icon name={glyph} size={24} color={camera ? 'white' : p.fg} />
      </View>
      <T
        role="action"
        numberOfLines={1}
        style={camera && { color: 'white', textShadowColor: '#111110', textShadowRadius: 4 }}
      >
        {children}
      </T>
    </Pressable>
  )
}

export function ReadTag({
  paste,
  camera,
  photo,
  onRead,
  onBusy,
  disabled,
}: {
  paste: ReactNode
  camera: boolean
  photo: ReactNode
  onRead: (link: string) => void
  onBusy: (busy: boolean) => void
  disabled: boolean
}) {
  const r = useTap()
  useFocusEffect(useCallback(() => () => onBusy(false), [onBusy]))
  return (
    <>
      {r.busy || r.message ? (
        <T
          role="bodySm"
          accessibilityLiveRegion="polite"
          style={{ color: 'white', backgroundColor: '#131311', textAlign: 'center', padding: 12, borderRadius: 18 }}
        >
          {r.busy ? 'Hold near a sticker or the other phone.' : r.message}
        </T>
      ) : null}
      {r.settings}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {paste}
        <ScanAction
          camera={camera}
          glyph="contactless-payment"
          disabled={!r.busy && disabled}
          onPress={() => {
            if (r.busy) {
              r.cancel()
              return
            }
            onBusy(true)
            void r.start(readTap, onRead).finally(() => onBusy(false))
          }}
        >
          {r.busy ? 'Cancel tap' : 'Read tag'}
        </ScanAction>
        {photo}
      </View>
    </>
  )
}
export function WriteSticker({ url, name }: { url: string; name: string }) {
  const r = useTap()
  const [verified, setVerified] = useState<VerifiedSticker>()
  const [locked, setLocked] = useState(false)
  const [locking, setLocking] = useState(false)
  if (!android) return null
  function lock(sticker: VerifiedSticker) {
    Alert.alert(
      'Permanently lock this sticker?',
      name +
        ' will stay on this sticker. You won’t be able to change the link or reuse it. You can still pause the counter.',
      [
        { text: 'Keep writable', style: 'cancel' },
        {
          text: 'Lock this sticker',
          style: 'destructive',
          onPress: () => {
            setLocking(true)
            void r.start(
              (signal) => writeCounter(signal, url, sticker),
              () => {
                setLocked(true)
                r.setMessage('Sticker locked. The counter link is permanent.')
              },
            )
          },
        },
      ],
    )
  }
  return (
    <View style={{ gap: 10 }}>
      {r.busy || r.message ? (
        <T role="bodySm" tone="fg2" accessibilityLiveRegion="polite">
          {r.busy
            ? locking
              ? 'Hold the same sticker near your phone to lock it.'
              : 'Hold a blank NDEF sticker near your phone. Keep it still until the link is verified.'
            : r.message}
        </T>
      ) : null}
      {r.settings}
      {r.busy ? (
        <Button kind="tonal" onPress={r.cancel}>
          Cancel tap
        </Button>
      ) : (
        <>
          <Button
            kind="secondary"
            glyph="contactless-payment"
            onPress={() => {
              setVerified(undefined)
              setLocked(false)
              setLocking(false)
              void r.start(
                (signal) => writeCounter(signal, url),
                (sticker) => {
                  setVerified(sticker)
                  r.setMessage(
                    'Counter link verified on the sticker.' +
                      (sticker.lockable
                        ? ' You can leave it writable or lock it permanently.'
                        : ' This sticker can’t be locked.'),
                  )
                },
              )
            }}
          >
            {verified ? 'Write another sticker' : 'Write NFC sticker'}
          </Button>
          {verified?.lockable && !locked && (
            <Button kind="tonal" onPress={() => lock(verified)}>
              Lock sticker permanently
            </Button>
          )}
        </>
      )}
    </View>
  )
}
