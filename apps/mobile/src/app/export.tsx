import { EXPORT_RANGES, paymentCsv, sayProblem } from '@kanjo/api-client'
import { CLUSTERS, shortAddress } from '@kanjo/domain'
import { useState } from 'react'
import { Pressable, Share, Platform, View } from 'react-native'
import { StorageAccessFramework, writeAsStringAsync, cacheDirectory, deleteAsync } from 'expo-file-system/legacy'
import { api } from '@/lib/api'
import { prefs, useActiveWallet, usePrefs } from '@/lib/prefs'
import { isSignedIn, useSession } from '@/lib/session'
import { Screen } from '@/ui/screen'
import { Button, ClusterChip } from '@/ui/parts'
import { T } from '@/ui/text'
import { Icon } from '@/ui/marks'
import { useEmber } from '@/lib/theme'

export default function Export() {
  const { cluster, currency } = usePrefs()
  const address = useActiveWallet()?.address
  const signed = isSignedIn(address, useSession())
  const p = useEmber()
  const [range, setRange] = useState<(typeof EXPORT_RANGES)[number]>('30 days')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const save = async () => {
    if (!address || busy) return
    setBusy(true)
    setMessage('')
    try {
      const file = await paymentCsv(api, { address, cluster, currency }, range)
      if (!file) {
        setMessage('No completed activity in this period.')
        return
      }
      if (prefs.get().active !== address || prefs.get().cluster !== cluster || !isSignedIn(address)) return
      if (Platform.OS === 'android') {
        const access = await StorageAccessFramework.requestDirectoryPermissionsAsync()
        if (!access.granted) return
        const uri = await StorageAccessFramework.createFileAsync(
          access.directoryUri,
          file.name.replace(/\.csv$/, ''),
          'text/csv',
        )
        await StorageAccessFramework.writeAsStringAsync(uri, file.text)
        setMessage('CSV saved to your folder.')
      } else {
        if (!cacheDirectory) throw new Error('no directory')
        const uri = cacheDirectory + file.name
        await writeAsStringAsync(uri, file.text)
        try {
          await Share.share({ url: uri })
        } finally {
          await deleteAsync(uri, { idempotent: true })
        }
      }
    } catch (e) {
      setMessage(sayProblem(e, 'Couldn’t export your activity. Try again.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Screen title="Export activity" kind="pushed" actions={<ClusterChip cluster={cluster} short />}>
      {address && signed ? (
        <View style={{ gap: 16 }}>
          <T role="bodySm">
            {CLUSTERS[cluster].label} · {shortAddress(address)}
          </T>
          <T role="bodySm">
            This CSV includes full amounts, addresses, available network fees and signatures for completed Kanjo
            payments.
            {cluster === 'mainnet'
              ? ' It also lists each swap fill. Fees appear once per transaction. Historical values in ' +
                currency +
                ' are estimates. Missing prices stay blank.'
              : ''}
          </T>
          <T role="title">Date range</T>
          <View accessibilityRole="radiogroup">
            {EXPORT_RANGES.map((item) => (
              <Pressable
                key={item}
                accessibilityRole="radio"
                accessibilityState={{ checked: item === range }}
                style={{
                  minHeight: 62,
                  paddingHorizontal: 14,
                  borderRadius: 18,
                  backgroundColor: item === range ? p.inset : 'transparent',
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
                disabled={busy}
                onPress={() => {
                  setRange(item)
                  setMessage('')
                }}
              >
                <T role="rowTitle">{item}</T>
                {item === range ? <Icon name="check" color={p.fg} /> : null}
              </Pressable>
            ))}
          </View>
          {message ? (
            <T role="bodySm" accessibilityLiveRegion="polite">
              {message}
            </T>
          ) : null}
          <Button busy={busy} onPress={() => void save()}>
            {Platform.OS === 'android' ? 'Save CSV' : 'Share CSV'}
          </Button>
        </View>
      ) : (
        <Button href={{ pathname: '/connect', params: { then: '/export' } }}>Sign in to export</Button>
      )}
    </Screen>
  )
}
