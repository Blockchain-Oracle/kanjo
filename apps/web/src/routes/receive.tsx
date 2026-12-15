import { receivingAddress } from '@kanjo/domain'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { useActiveWallet, usePrefs } from '@/lib/prefs'
import { ClusterChip } from '@/ui/parts'
import { KanjoMark, Icon } from '@/ui/marks'
import { QR } from '@/ui/qr'
import { Screen } from '@/ui/screen'
export const Route = createFileRoute('/receive')({ component: Receive })
function Receive() {
  const { cluster } = usePrefs()
  const wallet = useActiveWallet()
  const info = receivingAddress(wallet?.address, cluster)
  const [feedback, setFeedback] = useState({ key: '', text: '' })
  const key = cluster + '/' + wallet?.address
  const status = feedback.key === key ? feedback.text : ''
  const show = (text: string) => setFeedback({ key, text })
  async function send(share: boolean) {
    if (!info) return
    try {
      if (share && navigator.share) {
        await navigator.share({ text: info.share })
        return
      }
      await navigator.clipboard.writeText(share ? info.share : info.address)
      show(share ? 'Address and network copied' : 'Address copied')
    } catch (error) {
      if ((error as Error).name !== 'AbortError') show('Select the address above to copy it.')
    }
  }
  return (
    <Screen title="Receive" kind="pushed" narrow actions={<ClusterChip cluster={cluster} short />}>
      <div className="stack-sm desk-narrow center receive" style={{ maxWidth: 440 }}>
        {info ? (
          <>
            <div className="qr-card">
              <div className="qr-wrap">
                <QR url={info.address} label={'QR for ' + info.address + ' on ' + info.network} />
                <span className="qr-mark" aria-hidden="true" style={{ width: 30, height: 30 }}>
                  <KanjoMark />
                </span>
              </div>
              <span className="qr-caption">{info.caption}</span>
            </div>
            <p className="mono address-full" style={{ userSelect: 'all' }}>
              {info.address}
            </p>
            <div className="buttons-row">
              <button className="button tonal" onClick={() => void send(false)}>
                <Icon name={status === 'Address copied' ? 'check' : 'copy'} />
                Copy
              </button>
              <button className="button tonal" onClick={() => void send(true)}>
                <Icon name="share-network" />
                {typeof navigator.share === 'function' ? 'Share' : 'Copy with network'}
              </button>
            </div>
            {status && (
              <p className="body-sm" role="status">
                {status}
              </p>
            )}
            <div className="bill-card" style={{ textAlign: 'left' }}>
              <p className="row-title">{info.instruction}</p>
              <p className="body-sm">{info.networkNote}</p>
            </div>
            <Link className="button secondary" to="/connect" search={{ then: '/receive' }}>
              Choose another wallet
            </Link>
          </>
        ) : (
          <>
            <h2 className="title">Choose a receiving wallet</h2>
            <p className="body-sm">Connect or choose a wallet to show its address and QR code.</p>
            <Link className="button" to="/connect" search={{ then: '/receive' }}>
              Connect wallet
            </Link>
          </>
        )}
      </div>
    </Screen>
  )
}
