import { receivingAddress } from '@kanjo/domain'
import * as Clipboard from 'expo-clipboard'
import { useState } from 'react'
import { Share, View } from 'react-native'
import { useActiveWallet, usePrefs } from '@/lib/prefs'
import { useEmber } from '@/lib/theme'
import { Button, Card, ClusterChip } from '@/ui/parts'
import { QR } from '@/ui/qr'
import { KanjoMark } from '@/ui/marks'
import { Screen } from '@/ui/screen'
import { T } from '@/ui/text'

export default function Receive() {
  const { cluster } = usePrefs()
  const wallet = useActiveWallet()
  const info = receivingAddress(wallet?.address, cluster)
  const p = useEmber()
  const [status, setStatus] = useState<{ address: string; message: string } | null>(null)
  const message = status?.address === info?.address ? status?.message : ''
  const connect = { pathname: '/connect' as const, params: { then: '/receive' } }
  async function copy() {
    if (!info) return
    try {
      await Clipboard.setStringAsync(info.address)
      setStatus({ address: info.address, message: 'Address copied' })
    } catch {
      setStatus({ address: info.address, message: 'Select the address above to copy it.' })
    }
  }
  return (
    <Screen paper kind="pushed" title="Receive" actions={<ClusterChip cluster={cluster} short />}>
      {info ? (
        <View style={{ alignSelf: 'center', width: '100%', maxWidth: 440, gap: 15 }}>
          <Card style={{ alignItems: 'center' }}>
            <KanjoMark size={30} />
            <T role="title" style={{ textAlign: 'center' }}>
              {info.caption}
            </T>
            <QR url={info.address} label={'QR for ' + info.address + ' on ' + info.network} />
            <T role="mono" selectable style={{ textAlign: 'center', maxWidth: 254, alignSelf: 'center' }}>
              {info.address}
            </T>
          </Card>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <Button
              style={{ flexGrow: 1 }}
              glyph={message === 'Address copied' ? 'check' : 'copy'}
              kind="tonal"
              onPress={() => void copy()}
            >
              Copy
            </Button>
            <Button
              style={{ flexGrow: 1 }}
              glyph="share-network"
              kind="primary"
              onPress={() =>
                void Share.share({ message: info.share }).catch(() =>
                  setStatus({ address: info.address, message: 'Could not share. Copy the address instead.' }),
                )
              }
            >
              Share
            </Button>
          </View>
          {!!message && (
            <T role="bodySm" accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>
              {message}
            </T>
          )}
          <View style={{ backgroundColor: p.inset, padding: 16, borderRadius: 18, gap: 6 }}>
            <T role="rowTitle">{info.instruction}</T>
            <T role="bodySm" tone="fg2">
              {info.networkNote}
            </T>
          </View>
          <Button kind="secondary" href={connect}>
            Choose another wallet
          </Button>
        </View>
      ) : (
        <View style={{ gap: 14 }}>
          <T role="title">Choose a receiving wallet</T>
          <T role="bodySm">Set up or select a wallet to show its address and QR code.</T>
          <Button href={connect}>Set up wallet</Button>
        </View>
      )}
    </Screen>
  )
}
