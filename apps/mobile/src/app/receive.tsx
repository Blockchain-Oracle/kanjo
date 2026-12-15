import { isTestWallet, receivingAddress } from '@kanjo/domain'
import * as Clipboard from 'expo-clipboard'
import { router } from 'expo-router'
import { useState } from 'react'
import { Share, View } from 'react-native'
import { useActiveWallet, usePrefs } from '@/lib/prefs'
import { Button } from '@/ui/parts'
import { QR } from '@/ui/qr'
import { SheetPage } from '@/ui/sheet'
import { T } from '@/ui/text'

export default function Receive() {
  const { cluster } = usePrefs()
  const wallet = useActiveWallet()
  const info = receivingAddress(wallet?.address, cluster, isTestWallet(wallet))
  const [status, setStatus] = useState<{ address: string; message: string } | null>(null)
  const message = status?.address === info?.address ? status?.message : ''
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
    <SheetPage title="Receive">
      {info ? (
        <View style={{ gap: 14 }}>
          <T role="body" tone="fg2">
            {info.instruction}
          </T>
          <View style={{ alignItems: 'center', gap: 14, paddingVertical: 6 }}>
            <QR url={info.address} label={'QR for ' + info.address + ' on ' + info.network} />
            <T role="mono" selectable style={{ textAlign: 'center', maxWidth: 254 }}>
              {info.address}
            </T>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button
              style={{ flex: 1 }}
              glyph={message === 'Address copied' ? 'check' : 'copy'}
              kind="tonal"
              onPress={() => void copy()}
            >
              {message === 'Address copied' ? 'Copied' : 'Copy'}
            </Button>
            <Button
              style={{ flex: 1 }}
              glyph="share-network"
              onPress={() =>
                void Share.share({ message: info.share }).catch(() =>
                  setStatus({ address: info.address, message: 'Could not share. Copy the address instead.' }),
                )
              }
            >
              Share
            </Button>
          </View>
          {!!message && message !== 'Address copied' && (
            <T role="bodySm" accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>
              {message}
            </T>
          )}
          {info.networkNote ? (
            <T role="bodySm" style={{ textAlign: 'center' }}>
              {info.networkNote}
            </T>
          ) : null}
        </View>
      ) : (
        <View style={{ gap: 14 }}>
          <T role="body" tone="fg2">
            Connect a wallet to show its address and QR code.
          </T>
          <Button onPress={() => router.replace({ pathname: '/connect', params: { then: '/receive' } })}>
            Connect wallet
          </Button>
        </View>
      )}
    </SheetPage>
  )
}
