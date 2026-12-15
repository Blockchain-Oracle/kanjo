import { useScanner } from '@kanjo/api-client'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { api, API_URL } from '@/lib/api'
import { useToMainnet } from '@/lib/network'
import { setPrefs, usePrefs, LOCALE } from '@/lib/prefs'
import { useDesktop } from '@/lib/view'
import { ClusterChip, PriceCredit } from '@/ui/parts'
import { Icon } from '@/ui/marks'
import { Screen } from '@/ui/screen'
import { Sheet } from '@/ui/sheet'

export const Route = createFileRoute('/scan')({ component: Scan })
const origins = [location.origin, API_URL, 'https://app.kanjo.84.46.247.92.sslip.io']

// Decode in the browser. No image, video frame or clipboard content goes to an upload service.
async function decode(source: CanvasImageSource, width: number, height: number, limit: number) {
  const canvas = document.createElement('canvas')
  const fit = Math.min(1, limit / Math.max(width, height))
  canvas.width = Math.max(1, Math.round(width * fit))
  canvas.height = Math.max(1, Math.round(height * fit))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error()
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const { default: jsQR } = await import('jsqr')
  return jsQR(pixels.data, pixels.width, pixels.height)?.data
}
function Webcam({ found, failed }: { found: (value: string) => void; failed: (reason: string) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const callback = useRef({ found, failed })
  useEffect(() => {
    callback.current = { found, failed }
  })
  useEffect(() => {
    const el = video.current
    if (!el) return
    let disposed = false,
      stream: MediaStream | undefined,
      timer: number | undefined
    const stop = () => {
      disposed = true
      window.clearTimeout(timer)
      stream?.getTracks().forEach((track) => track.stop())
      el.srcObject = null
    }
    function error(message: string) {
      if (!disposed) {
        stop()
        callback.current.failed(message)
      }
    }
    const scan = async () => {
      if (disposed) return
      try {
        if (el.videoWidth && el.videoHeight && el.readyState >= 2) {
          const data = await decode(el, el.videoWidth, el.videoHeight, 960)
          if (disposed) return
          if (data) {
            stop()
            callback.current.found(data)
            return
          }
        }
        timer = window.setTimeout(() => void scan(), 250)
      } catch {
        error('Couldn’t read the camera. Choose a photo or paste the link.')
      }
    }
    const open = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        })
        if (disposed) {
          stop()
          return
        }
        el.srcObject = stream
        stream
          .getVideoTracks()[0]
          ?.addEventListener('ended', () => error('Camera disconnected. Try again or choose a photo.'))
        await el.play()
        await scan()
      } catch (e) {
        error(
          e instanceof DOMException && e.name === 'NotAllowedError'
            ? 'Camera access is off. Allow it in your browser settings, or use a photo or link.'
            : 'Camera unavailable. Choose a photo or paste the link.',
        )
      }
    }
    const hide = () => {
      if (document.hidden) error('Camera paused. Open it again to continue.')
    }
    document.addEventListener('visibilitychange', hide)
    void open()
    return () => {
      document.removeEventListener('visibilitychange', hide)
      stop()
    }
  }, [])
  return (
    <div className="scan-viewport">
      <video autoPlay muted playsInline ref={video} aria-label="QR scanner" />
      <div className="scan-frame" aria-hidden="true" />
      <p>Point at a payment QR, wallet address or token</p>
    </div>
  )
}

function Scan() {
  const desktop = useDesktop()
  const navigate = useNavigate()
  const toMainnet = useToMainnet()
  const { cluster } = usePrefs()
  const s = useScanner(api, cluster, LOCALE, origins)
  const [camera, setCamera] = useState(false)
  const [reading, setReading] = useState(false)
  const [copy, setCopy] = useState('Copy address')
  const field = useRef<HTMLInputElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const { bill, token } = s
  const close = () => {
    s.close()
    setCamera(false)
    setCopy('Copy address')
  }
  const paste = () => {
    close()
    window.setTimeout(() => field.current?.focus(), 300)
  }
  const inspect = (value: string) => {
    setCamera(false)
    s.accept(value)
  }
  async function photo(image: File) {
    setReading(true)
    s.setMessage('')
    try {
      const bitmap = await createImageBitmap(image)
      try {
        const raw = await decode(bitmap, bitmap.width, bitmap.height, 1800)
        if (raw) inspect(raw)
        else s.setMessage('No QR found. Choose a clearer photo or paste the link.')
      } finally {
        bitmap.close()
      }
    } catch {
      s.setMessage('Couldn’t read this photo. Choose another image or paste the link.')
    } finally {
      setReading(false)
    }
  }
  const cameraButton = (
    <button
      disabled={reading}
      type="button"
      className={desktop ? 'button secondary' : 'button'}
      onClick={() => {
        s.setMessage('')
        setCamera(true)
      }}
    >
      <Icon name="scan" />
      {desktop ? 'Use this computer’s camera' : 'Use camera'}
    </button>
  )
  return (
    <Screen kind="pushed" title="Pay" narrow actions={<ClusterChip cluster={cluster} short />}>
      <div className="desk-narrow scan-page">
        {!desktop && (
          <div className="scan-intro">
            <div className="scan-frame" aria-hidden="true">
              <Icon name="scan" />
            </div>
            <p>Scan a payment QR, wallet address or token</p>
            {cameraButton}
          </div>
        )}
        <form
          className="stack-sm"
          onSubmit={(e) => {
            e.preventDefault()
            inspect(s.input)
          }}
        >
          <label className="row-title" htmlFor="scan-input">
            Payment link or Solana address
          </label>
          <div className="asset-search">
            <input
              id="scan-input"
              ref={field}
              value={s.input}
              onChange={(e) => s.setInput(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              autoCapitalize="none"
              placeholder="Paste here"
              maxLength={4097}
            />
          </div>
          <button className={desktop ? 'button' : 'button secondary'} disabled={reading || !s.input.trim()}>
            Check link or address
          </button>
        </form>
        {desktop && cameraButton}
        <input
          hidden
          type="file"
          ref={file}
          accept="image/*"
          onChange={(e) => {
            const image = e.target.files?.[0]
            e.target.value = ''
            if (image) void photo(image)
          }}
        />
        <button type="button" disabled={reading} className="button secondary" onClick={() => file.current?.click()}>
          {reading ? 'Reading…' : 'Upload a photo of a QR'}
        </button>
        {s.message && <p role="alert">{s.message}</p>}
        <p className="small">Photos and camera frames stay on this device.</p>
      </div>
      <Sheet open={camera || !!s.code} title={camera ? 'Scan a QR code' : s.title} onClose={close}>
        {camera ? (
          <Webcam
            found={inspect}
            failed={(reason) => {
              setCamera(false)
              s.setMessage(reason)
            }}
          />
        ) : (
          <div className="scan-result">
            {s.loading ? (
              <p role="status">Checking…</p>
            ) : s.failed ? (
              <>
                <p role="alert">{s.problem}</p>
                <button className="button" onClick={s.retry}>
                  Try again
                </button>
              </>
            ) : (
              <>
                {s.amount && <h2>{s.amount}</h2>}
                {s.detail && (
                  <p className="row-title" dir="auto">
                    {s.detail}
                  </p>
                )}
                {!!s.address && <p className="mono">{s.address}</p>}
                {s.mint && s.address !== s.mint && <p className="mono">Mint · {s.mint}</p>}
                <p>{s.caption}</p>
                {bill && <PriceCredit at={bill.rateSourceAt} locale={LOCALE} />}
                {s.switchTo && (
                  <button
                    className="button"
                    onClick={() => {
                      if (s.switchTo === 'mainnet') toMainnet()
                      else setPrefs({ cluster: 'devnet' })
                    }}
                  >
                    {s.switchLabel}
                  </button>
                )}
                {s.sendTo && (
                  <button
                    className="button"
                    onClick={() => void navigate({ to: '/send', search: { to: s.sendTo! }, replace: true })}
                  >
                    Send to this address
                  </button>
                )}
                {s.counter && (
                  <button
                    className="button"
                    onClick={() => void navigate({ to: '/c/$id', params: { id: s.counter! }, replace: true })}
                  >
                    Open counter
                  </button>
                )}
                {bill && (
                  <button
                    className="button"
                    onClick={() => {
                      if (bill.cluster !== cluster) setPrefs({ cluster: bill.cluster })
                      void navigate({ to: '/r/$id', params: { id: bill.id }, replace: true })
                    }}
                  >
                    {s.action}
                  </button>
                )}
                {token && (
                  <button
                    className="button"
                    onClick={() => void navigate({ to: '/token/$ref', params: { ref: token }, replace: true })}
                  >
                    Open token check
                  </button>
                )}
                {s.address && !s.switchTo && (
                  <button
                    className={token ? 'button secondary' : 'button'}
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(s.address)
                        setCopy('Copied')
                      } catch {
                        setCopy('Select the address to copy')
                      }
                    }}
                  >
                    {copy}
                  </button>
                )}
              </>
            )}
            <button className="button secondary" onClick={close}>
              Scan again
            </button>
            {s.code?.kind === 'unsupported' && (
              <button className="button tonal" onClick={paste}>
                Paste instead
              </button>
            )}
          </div>
        )}
      </Sheet>
    </Screen>
  )
}
