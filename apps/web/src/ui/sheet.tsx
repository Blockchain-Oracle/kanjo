/**
 * The sheet (S02 check 12): a drawer that swipes down below 810 px, a centred 480 px dialog above,
 * both drawn with the board's `.sheet` and `.scrim`. Base UI traps focus, closes on Esc and a scrim
 * press, announces the title and returns focus to what opened it. A `locked` sheet (waiting on a
 * wallet) closes only through its own Cancel, so nothing in flight is dropped by a stray press.
 */
import { Dialog } from '@base-ui/react/dialog'
import { Drawer } from '@base-ui/react/drawer'
import type { ReactNode } from 'react'

import { useDesktop } from '@/lib/view'

import { Icon } from './marks'

export function Sheet({
  open,
  onClose,
  title,
  label,
  locked = false,
  children,
}: {
  open: boolean
  onClose: () => void
  /** Shown as the sheet's heading with a close button; omit for a sheet with its own heading. */
  title?: string
  /** The accessible name when there is no visible title. */
  label?: string
  locked?: boolean
  children: ReactNode
}) {
  const desktop = useDesktop()
  const onOpenChange = (next: boolean) => {
    if (!next && !locked) onClose()
  }
  const head = title ? (
    <div className="sheet-head">
      {desktop ? (
        <Dialog.Title className="title">{title}</Dialog.Title>
      ) : (
        <Drawer.Title className="title">{title}</Drawer.Title>
      )}
      {locked ? null : desktop ? (
        <Dialog.Close className="icon-button" aria-label="Close">
          <Icon name="x" />
        </Dialog.Close>
      ) : (
        <Drawer.Close className="icon-button" aria-label="Close">
          <Icon name="x" />
        </Drawer.Close>
      )}
    </div>
  ) : null

  if (desktop) {
    return (
      <Dialog.Root open={open} onOpenChange={onOpenChange} disablePointerDismissal={locked}>
        <Dialog.Portal>
          <Dialog.Backdrop className="scrim" />
          <Dialog.Popup className="sheet" aria-label={title ? undefined : label}>
            {head}
            {children}
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    )
  }
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} disablePointerDismissal={locked} swipeDirection="down">
      <Drawer.Portal>
        <Drawer.Backdrop className="scrim" />
        <Drawer.Viewport className="sheet-viewport">
          <Drawer.Popup
            className="sheet drawer"
            aria-label={title ? undefined : label}
            {...(locked ? { 'data-base-ui-swipe-ignore': '' } : {})}
          >
            <div className="sheet-handle" aria-hidden="true" />
            <Drawer.Content>
              {head}
              {children}
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  )
}
