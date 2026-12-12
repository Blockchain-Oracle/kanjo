/**
 * Sheets live in the URL (`?sheet=network`), so browser back closes one and a reload keeps it open.
 * Opening pushes a history entry marked as ours; closing goes back over it, or, for a sheet that
 * arrived in the link itself, replaces the URL without it.
 */
import { useLocation, useNavigate, useRouter } from '@tanstack/react-router'

declare module '@tanstack/history' {
  interface HistoryState {
    sheetOpened?: boolean
  }
}

export function useSheet<Name extends string>() {
  const router = useRouter()
  const navigate = useNavigate()
  const location = useLocation()
  const sheet = (location.search as { sheet?: string }).sheet as Name | undefined
  return {
    sheet,
    open(name: Name) {
      void navigate({
        to: '.',
        search: (prev: Record<string, unknown>) => ({ ...prev, sheet: name }),
        state: { sheetOpened: true },
      })
    },
    close() {
      if (router.state.location.state.sheetOpened) router.history.back()
      else
        void navigate({
          to: '.',
          search: (prev: Record<string, unknown>) => {
            const next = { ...prev }
            delete next.sheet
            return next
          },
          replace: true,
        })
    },
  }
}
