import Balance from './Balance.ios'
import Market from './Market.ios'
import { geckoMark } from './art'
import type { Snapshot } from './snapshot'
export async function installed() {
  return true
}
export async function publish(snapshot: Snapshot) {
  const data = { ...snapshot, gecko: geckoMark }
  const now = new Date()
  const { theme, market, asset, quote, change, marketStamp, priceLink, marketAt, marketStale } = data
  // The price widget must never carry the wallet or portfolio in its app-group timeline.
  const publicOnly = {
    logo: data.logo,
    gecko: data.gecko,
    trend: data.trend,
    theme,
    market,
    asset,
    quote,
    change,
    marketStamp,
    priceLink,
    marketAt,
    marketStale,
  }
  Balance.updateTimeline([
    { date: now, props: data },
    ...(!data.stale && data.at + 900000 > Date.now()
      ? [{ date: new Date(data.at + 900000), props: { ...data, stale: true } }]
      : []),
  ])
  Market.updateTimeline([
    { date: now, props: publicOnly },
    ...(!marketStale && marketAt + 900000 > Date.now()
      ? [{ date: new Date(marketAt + 900000), props: { ...publicOnly, marketStale: true } }]
      : []),
  ])
}
export async function pinWidget(_wide: boolean, _market: boolean) {
  return false
}
