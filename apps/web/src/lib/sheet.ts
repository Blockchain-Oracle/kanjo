/**
 * Sheets live in the URL (`?sheet=network`), so browser back closes one and a reload keeps it open.
 * Opening pushes a history entry marked as ours; closing goes back over it, or, for a sheet that
 * arrived in the link itself, replaces the URL without it.
 */
import { redirect, useLocation, useNavigate, useRouter, type ParsedLocation } from '@tanstack/react-router'

declare module '@tanstack/history' {
  interface HistoryState {
    sheetOpened?: boolean
  }
}

/** The last page shown, without its sheet: what a drawer opened by its own address sits over. */
let page: { pathname: string; search: Record<string, unknown> } | null = null

export function rememberPage({ pathname, search }: ParsedLocation) {
  if (pathname === '/connect') return
  const rest: Record<string, unknown> = { ...search }
  delete rest.sheet
  delete rest.next
  page = { pathname, search: rest }
}

/**
 * `/connect`, `/add`, `/receive` and `/test-funds` are drawers with an address: following a link to one opens it over
 * the page the person is on, and a link from outside opens it over Home. `next` is where
 * connecting or the faucet goes on to.
 */
export function openOverPage(sheet: 'connect' | 'add' | 'receive' | 'faucet', next?: string) {
  return redirect({
    to: (page?.pathname ?? '/') as '/',
    search: { ...page?.search, sheet, next },
    state: page ? { sheetOpened: true } : {},
    replace: true,
  })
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
            delete next.next
            return next
          },
          replace: true,
        })
    },
  }
}
