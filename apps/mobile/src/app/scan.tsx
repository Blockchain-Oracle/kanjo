import { useScanner } from '@kanjo/api-client'
import { CameraView, scanFromURLAsync, useCameraPermissions } from 'expo-camera'
import * as Clipboard from 'expo-clipboard'
import * as Picker from 'expo-image-picker'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import {
  AppState,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { api, API_URL } from '@/lib/api'
import { APP_ORIGIN } from '@/lib/config'
import { toMainnet } from '@/lib/network'
import { LOCALE, setPrefs, usePrefs } from '@/lib/prefs'
import { useEmber } from '@/lib/theme'
import { Icon } from '@/ui/marks'
import { Button, PriceCredit, ClusterChip, Moment, MoneyDisplay, Stack, Spread } from '@/ui/parts'
import { ReadTag, ScanAction } from '@/ui/tap'
import { Sheet } from '@/ui/sheet'
import { FACE, T } from '@/ui/text'

const origins = [APP_ORIGIN, API_URL, process.env.EXPO_PUBLIC_SHARE_ORIGIN ?? APP_ORIGIN]
const corners = ['tl', 'tr', 'bl', 'br'] as const
export default function Scanner() {
  const { cluster } = usePrefs()
  const s = useScanner(api, cluster, LOCALE, origins)
  const p = useEmber()
  const insets = useSafeAreaInsets()
  const { height, width } = useWindowDimensions()
  const [permission, request, refresh] = useCameraPermissions()
  const [focused, setFocused] = useState(false)
  const [active, setActive] = useState(AppState.currentState === 'active')
  const [torch, setTorch] = useState(false)
  const [paste, setPaste] = useState(false)
  const [tapping, setTapping] = useState(false)
  const [reading, setReading] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [copied, setCopied] = useState(false)
  const [copyProblem, setCopyProblem] = useState(false)
  useFocusEffect(
    useCallback(() => {
      setFocused(true)
      return () => {
        setFocused(false)
        setTorch(false)
      }
    }, []),
  )
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      setActive(state === 'active')
      if (state === 'active') void refresh()
      else setTorch(false)
    })
    return () => sub.remove()
  }, [refresh])
  const blocked = permission && !permission.granted && !permission.canAskAgain
  const camera = permission?.granted && !unavailable
  const scanning = focused && active && camera && !s.code && !tapping && !reading && !paste
  const size = Math.min(
    240,
    (width - (width < 360 ? 32 : 44)) * 0.8,
    Math.max(104, height - insets.top - insets.bottom - 380),
  )
  const dismiss = () => (router.canGoBack() ? router.back() : router.replace('/'))
  const close = () => {
    s.close()
    setCopied(false)
    setCopyProblem(false)
  }
  const inspect = (data: string) => {
    if (data.trim()) {
      setTorch(false)
      setPaste(false)
    }
    s.accept(data)
  }
  async function choosePhoto() {
    setTorch(false)
    s.setMessage('')
    setReading(true)
    try {
      const selection = await Picker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false })
      if (selection.canceled) return
      const uri = selection.assets[0]?.uri
      const codes = uri ? await scanFromURLAsync(uri, ['qr']) : []
      const results = [...new Set(codes.map((c) => c.data).filter(Boolean))]
      if (results.length === 1 && results[0]) inspect(results[0])
      else
        s.setMessage(
          results.length > 1
            ? 'Crop your photo to one QR code.'
            : 'No QR found. Choose a clearer photo or paste the link.',
        )
    } catch {
      s.setMessage('Couldn’t read this photo. Choose another image or paste the link.')
    } finally {
      setReading(false)
    }
  }
  async function cameraAccess() {
    try {
      setUnavailable(false)
      if (blocked) await Linking.openSettings()
      else await request()
    } catch {
      s.setMessage('Open Settings to allow camera access, or paste a link instead.')
    }
  }
  async function pasteFromClipboard() {
    try {
      const value = await Clipboard.getStringAsync()
      s.setInput(value)
      inspect(value)
    } catch {
      s.setMessage('Paste the link directly in the field.')
    }
  }
  const { bill, token } = s
  return (
    <View style={{ flex: 1, backgroundColor: camera ? '#191918' : p.surface }}>
      {scanning && (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          enableTorch={torch}
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => inspect(data)}
          onMountError={() => {
            setTorch(false)
            setUnavailable(true)
          }}
        />
      )}
      <View
        style={{
          paddingTop: insets.top,
          paddingHorizontal: width < 360 ? 14 : 20,
          backgroundColor: camera ? '#191918' : p.surface,
        }}
      >
        <Spread style={{ height: 46 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={camera ? 'Back' : 'Close scanner'}
            hitSlop={10}
            onPress={dismiss}
          >
            <Icon name="arrow-left" size={24} color={camera ? 'white' : p.fg} />
          </Pressable>
          <ClusterChip cluster={cluster} short camera={!!camera} />
        </Spread>
      </View>
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          gap: camera ? 26 : 16,
          paddingTop: camera ? 20 : 10,
          paddingBottom: insets.bottom + (camera ? 48 : 16),
          paddingHorizontal: width < 360 ? 14 : 20,
          backgroundColor: camera ? '#00000040' : p.surface,
        }}
      >
        {camera ? (
          <>
            <Spread>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close scanner"
                onPress={dismiss}
                style={styles.chip}
              >
                <Icon name="x" size={23} color="white" />
              </Pressable>
              <Pressable
                accessibilityRole="switch"
                accessibilityLabel="Torch"
                accessibilityState={{ checked: torch }}
                style={styles.chip}
                onPress={() => setTorch((t) => !t)}
              >
                <Icon name="lightning" color={torch ? '#ffdf7a' : 'white'} size={23} />
              </Pressable>
            </Spread>
            <T role="page" style={styles.white}>
              {s.code ? 'Found it' : 'Pay'}
            </T>
            <View style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: size, height: size }}>
                {corners.map((c) => (
                  <View key={c} style={[styles.corner, styles[c]]} />
                ))}
              </View>
            </View>
            <T role="bodySm" style={styles.white}>
              Scan a bill or counter
            </T>
          </>
        ) : (
          <Moment glyph="scan" title={blocked ? 'Camera access is off' : unavailable ? 'Camera unavailable' : 'Pay'}>
            {blocked
              ? 'Allow the camera in Settings or use another way to pay.'
              : unavailable
                ? 'Use a photo or paste a link.'
                : 'Allow camera access to scan a QR code.'}
          </Moment>
        )}
        <Stack gap={10}>
          {!!s.message && !paste && (
            <T role="small" style={camera && [styles.white, styles.overVideo]} accessibilityLiveRegion="polite">
              {s.message}
            </T>
          )}
          <ReadTag
            camera={!!camera}
            disabled={reading || !!s.code || paste}
            onRead={inspect}
            onBusy={setTapping}
            paste={
              <ScanAction
                camera={!!camera}
                glyph="link"
                disabled={reading || tapping}
                onPress={() => {
                  setTorch(false)
                  s.setMessage('')
                  setPaste(true)
                }}
              >
                Paste link
              </ScanAction>
            }
            photo={
              <ScanAction
                camera={!!camera}
                glyph="image"
                disabled={reading || tapping}
                onPress={() => void choosePhoto()}
              >
                {reading ? 'Reading…' : 'Photo'}
              </ScanAction>
            }
          />
        </Stack>
        {!camera && !unavailable && (
          <Button onPress={() => void cameraAccess()}>{blocked ? 'Open Settings' : 'Use camera'}</Button>
        )}
      </ScrollView>
      <Sheet
        open={paste || !!s.code}
        title={paste ? 'Paste a link or address' : s.title}
        onClose={() => {
          setPaste(false)
          close()
        }}
      >
        {paste ? (
          <Stack gap={12}>
            <TextInput
              value={s.input}
              onChangeText={s.setInput}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={4097}
              placeholder="Payment link or Solana address"
              placeholderTextColor={p.fg2}
              accessibilityLabel="Payment link or Solana address"
              onSubmitEditing={() => inspect(s.input)}
              style={{
                letterSpacing: 0,
                paddingHorizontal: 16,
                borderRadius: 18,
                backgroundColor: p.inset,
                minHeight: 50,
                fontFamily: FACE[400],
                fontSize: 15,
                color: p.fg,
              }}
            />
            {!!s.message && (
              <T role="small" tone="fail">
                {s.message}
              </T>
            )}
            {s.input.trim() ? (
              <Button onPress={() => inspect(s.input)}>Check link or address</Button>
            ) : (
              <Button onPress={() => void pasteFromClipboard()}>Paste from clipboard</Button>
            )}
          </Stack>
        ) : (
          <Stack gap={12}>
            {s.loading ? (
              <T role="body">Checking…</T>
            ) : s.failed ? (
              <>
                <T role="body">{s.problem}</T>
                <Button onPress={s.retry}>Try again</Button>
              </>
            ) : (
              <>
                {!!s.amount && <MoneyDisplay text={s.amount} />}
                {!!s.detail && <T role="rowTitle">{s.detail}</T>}
                {!!s.address && (
                  <T selectable role="mono">
                    {s.address}
                  </T>
                )}
                {!!s.mint && s.address !== s.mint && (
                  <T selectable role="mono">
                    Mint · {s.mint}
                  </T>
                )}
                <T role="body" tone="fg2" selectable>
                  {s.caption}
                </T>
                {bill && <PriceCredit at={bill.rateSourceAt} locale={LOCALE} />}
                {s.switchTo && (
                  <Button
                    onPress={() => {
                      if (s.switchTo === 'mainnet') toMainnet()
                      else setPrefs({ cluster: 'devnet' })
                    }}
                  >
                    {s.switchLabel}
                  </Button>
                )}
                {s.sendTo && (
                  <Button onPress={() => router.replace({ pathname: '/send', params: { to: s.sendTo! } })}>
                    Send to this address
                  </Button>
                )}
                {s.counter && (
                  <Button onPress={() => router.replace({ pathname: '/c/[id]', params: { id: s.counter! } })}>
                    Open counter
                  </Button>
                )}
                {bill && (
                  <Button
                    onPress={() => {
                      if (bill.cluster !== cluster) setPrefs({ cluster: bill.cluster })
                      router.replace({ pathname: '/r/[id]', params: { id: bill.id } })
                    }}
                  >
                    {s.action}
                  </Button>
                )}
                {token && (
                  <Button onPress={() => router.replace({ pathname: '/token/[ref]', params: { ref: token } })}>
                    Open token check
                  </Button>
                )}
                {!!s.address && !s.switchTo && (
                  <Button
                    kind={token ? 'secondary' : 'primary'}
                    onPress={() =>
                      void Clipboard.setStringAsync(s.address)
                        .then(() => setCopied(true))
                        .catch(() => setCopyProblem(true))
                    }
                  >
                    {copied ? 'Copied' : copyProblem ? 'Retry copy' : 'Copy address'}
                  </Button>
                )}
              </>
            )}
            <Button kind="secondary" onPress={close}>
              Scan again
            </Button>
            {s.code?.kind === 'unsupported' && (
              <Button
                kind="tonal"
                onPress={() => {
                  close()
                  setPaste(true)
                }}
              >
                Paste instead
              </Button>
            )}
          </Stack>
        )}
      </Sheet>
    </View>
  )
}
const styles = StyleSheet.create({
  overVideo: {
    backgroundColor: '#131311da',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 15,
    overflow: 'hidden',
  },
  white: { color: 'white', textAlign: 'center', textShadowColor: '#0008', textShadowRadius: 5 },
  chip: {
    backgroundColor: '#30302e',
    minWidth: 48,
    minHeight: 50,
    paddingHorizontal: 14,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  corner: { position: 'absolute', width: 44, height: 44, borderColor: '#fff' },
  tl: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 16 },
  tr: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 16 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 16 },
  br: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 16 },
})
