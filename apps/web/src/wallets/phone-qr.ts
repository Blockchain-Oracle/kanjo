/**
 * The QR for "Wallet on your phone" shows in our own connecting sheet, not in the wallet library's
 * modal (S02 checks 12, 22, 26).
 *
 * wallet-standard-mobile 0.7.2 draws its remote modal as the custom element
 * `mobile-wallet-adapter-remote-connection-modal`, and defines that tag only when nothing has defined
 * it yet (`if (!customElements.get(tag)) customElements.define(...)`). So Kanjo defines the tag first,
 * with an element that draws nothing: the library still appends it, hands it the QR as a canvas
 * (`qrCode`), gives it `onDismiss`, and removes it when the wallet answers or the session ends. This
 * file turns those calls into a small store the sheet reads, and Cancel calls `onDismiss` with an
 * event, which is how the library's own close button ends the session (the scenario closes, and the
 * pending connect rejects with ERROR_SESSION_CLOSED).
 *
 * The same holds for `mobile-wallet-adapter-loading-spinner`, the library's own overlay while a wallet on
 * this phone answers (Chrome for Android, WC #1): ours is the connecting sheet, so the tag draws nothing,
 * and Cancel dismisses it with an event, which is how the library's spinner closes the local session.
 */
import { useSyncExternalStore } from 'react'

const TAG = 'mobile-wallet-adapter-remote-connection-modal'
const SPINNER_TAG = 'mobile-wallet-adapter-loading-spinner'

type Handoff = { open: boolean; qr: string | null }

let state: Handoff = { open: false, qr: null }
const listeners = new Set<() => void>()

function set(next: Handoff) {
  state = next
  listeners.forEach((listener) => listener())
}

class PhoneHandoffElement extends HTMLElement {
  onDismiss?: (event?: Event) => void

  set qrCode(canvas: HTMLCanvasElement | undefined) {
    if (this.isConnected && canvas) set({ open: true, qr: canvas.toDataURL('image/png') })
  }

  connectedCallback() {
    this.hidden = true
    set({ open: true, qr: null })
  }

  disconnectedCallback() {
    if (!document.querySelector(TAG)) set({ open: false, qr: null })
  }
}

class SilentSpinnerElement extends HTMLElement {
  onDismiss?: (event?: Event) => void

  connectedCallback() {
    this.hidden = true
  }
}

/** Call before `registerMwa`, so the library finds both tags already defined. */
export function definePhoneHandoff() {
  if (!customElements.get(TAG)) customElements.define(TAG, PhoneHandoffElement)
  if (!customElements.get(SPINNER_TAG)) customElements.define(SPINNER_TAG, SilentSpinnerElement)
}

/** Ends the phone session the library is waiting on, as its own close buttons would. */
export function cancelPhoneHandoff() {
  document.querySelector<PhoneHandoffElement>(TAG)?.onDismiss?.(new Event('cancel'))
  document.querySelector<SilentSpinnerElement>(SPINNER_TAG)?.onDismiss?.(new Event('cancel'))
}

export function usePhoneHandoff() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => state,
  )
}
