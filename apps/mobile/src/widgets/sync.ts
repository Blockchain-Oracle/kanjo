import { useEffect } from 'react'
import { AppState } from 'react-native'
import { usePrefs } from '../lib/prefs'
import { queryClient } from '../lib/api'
import { useWidgetSettings, identity, cache, cached, update } from './snapshot'
import { installed, publish } from './bridge'

let revision = 0
let publishing = Promise.resolve()
export async function syncWidgets(force = false) {
  const key = identity()
  if (cache.get()?.scope !== key) cache.set(null)
  if (!force && !(await installed())) return
  if (identity() !== key) return
  const turn = ++revision
  const current = () => turn === revision && identity() === key
  if (!current()) return
  const show = () => {
    publishing = publishing
      .catch(() => undefined)
      .then(async () => {
        if (current()) await publish(cached())
      })
    return publishing
  }
  // Hide, disconnect and wallet changes must replace the old value before waiting for the network.
  await show()
  if (!current()) return
  await update()
  if (current()) await show()
}
export function useWidgetSync() {
  const { active, currency, theme, hidden, cluster } = usePrefs()
  const { pin, lockValue } = useWidgetSettings()
  useEffect(() => {
    const reload = () => void syncWidgets().catch(() => undefined)
    reload()
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') reload()
    })
    let timer: ReturnType<typeof setTimeout> | undefined
    const dispose = queryClient.getQueryCache().subscribe((e) => {
      if (e.type !== 'updated' || e.action.type !== 'success') return
      const [root, network, address] = e.query.queryKey
      if (root !== 'holdings' || network !== cluster || address !== active) return
      clearTimeout(timer)
      timer = setTimeout(reload, 700)
    })
    return () => {
      clearTimeout(timer)
      sub.remove()
      dispose()
    }
  }, [active, currency, theme, hidden, cluster, pin, lockValue])
}
