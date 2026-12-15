/** Receive: the active wallet's address as a QR and text, in a drawer over the page that asked. */
import { isTestWallet, receivingAddress } from '@kanjo/domain'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'

import { useActiveWallet, usePrefs } from '@/lib/prefs'

import { KanjoMark, Icon } from './marks'
import { QR } from './qr'
import { Sheet } from './sheet'

export function ReceiveSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { cluster } = usePrefs()
  const wallet = useActiveWallet()
  const info = receivingAddress(wallet?.address, cluster, isTestWallet(wallet))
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
    <Sheet open={open} onClose={onClose} title="Receive">
      {info ? (
        <div className="stack-sm receive">
          <p>{info.instruction}</p>
          <div className="qr-card">
            <div className="qr-wrap">
              <QR url={info.address} label={'QR for ' + info.address + ' on ' + info.network} />
              <span className="qr-mark" aria-hidden="true" style={{ width: 30, height: 30 }}>
                <KanjoMark />
              </span>
            </div>
          </div>
          <p className="mono address-full center" style={{ userSelect: 'all' }}>
            {info.address}
          </p>
          <div className="buttons-row">
            <button type="button" className="button tonal" onClick={() => void send(false)}>
              <Icon name={status === 'Address copied' ? 'check' : 'copy'} />
              {status === 'Address copied' ? 'Copied' : 'Copy'}
            </button>
            <button type="button" className="button" onClick={() => void send(true)}>
              <Icon name="share-network" />
              {typeof navigator.share === 'function' ? 'Share' : 'Copy with network'}
            </button>
          </div>
          {status ? (
            <p className="body-sm center" role="status">
              {status}
            </p>
          ) : null}
          {info.networkNote ? <p className="body-sm center">{info.networkNote}</p> : null}
        </div>
      ) : (
        <div className="stack-sm">
          <p>Connect a wallet to show its address and QR code.</p>
          <Link className="button" to="/connect" search={{ then: '/receive' }} replace>
            Connect wallet
          </Link>
        </div>
      )}
    </Sheet>
  )
}
