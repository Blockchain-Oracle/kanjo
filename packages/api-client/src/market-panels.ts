import { ago, compactMoney, money, count, dateTime, percent, shortAddress, tokenAmount, type FiatCurrency } from '@kanjo/domain'
import type { useInstrument } from './discovery'

export type Instrument = ReturnType<typeof useInstrument>
export type DetailRow = {
  label: string
  value?: string
  sub?: string
  mint?: string
  href?: string
  address?: string
  share?: number
  logo?: string | null
}
export type ResearchPanel = {
  title: string
  note?: string
  figures?: [string, string][]
  rows?: DetailRow[]
  points?: [number, number][]
  split?: { buys: number; sells: number }
  credit?: { at?: string | number | null; stale?: boolean; chain?: boolean }
  retry?: () => void
}
export type ResearchSection = { name: string; panels: ResearchPanel[] }
type View = { currency: FiatCurrency; locale: string; fxRate: number | null }
export function marketPanels(
  a: Instrument,
  view: View,
  pool?: string,
  full = false,
  sortBy: 'price' | 'liquidity' = 'liquidity',
): ResearchSection[] {
  const { locale, currency, fxRate } = view
  const compact = (v?: number | null) => (full ? money : compactMoney)(v == null || fxRate == null ? null : v * fxRate, currency, locale)
  const number = (v?: number | null) => count(v, locale)
  const pct = (v?: number | null, signed = false) => percent(v, locale, { signed })
  const sections: ResearchSection[] = []
  const credit = (data?: { fetchedAt: string; sourceAt: string | null; stale: boolean }, chain = true) => ({
    at: data?.sourceAt ?? data?.fetchedAt,
    chain,
    stale: data?.stale,
  })
  const f = a.facts
  if (a.security) {
    const security = a.security
    const issuers = a.issuers.data?.value.issuers ?? []
    const compare: ResearchPanel[] = [
      {
        title: 'Token average',
        note: 'Each issuer has a separate Solana market. Differences below compare its token with the average for this asset.',
        figures: [
          ['24h change', pct(security.market.change24h, true)],
          ['24h volume', compact(security.market.volume)],
          ['24h low', a.format(security.market.low24h)],
          ['24h high', a.format(security.market.high24h)],
        ],
        credit: { at: a.at, stale: a.stale },
      },
    ]
    if (!security.solana.length) compare.push({ title: 'Solana issuers', note: 'No Solana issuer is listed for this asset.' })
    const markets = security.solana.map((t) => ({ t, data: issuers.find((item) => item.mint === t.mint) }))
    markets.sort((a, b) => {
      const first = a.data?.[sortBy],
        second = b.data?.[sortBy]
      if (first == null || second == null) return Number(first == null) - Number(second == null)
      return sortBy === 'price' ? first - second : second - first
    })
    for (const { t, data } of markets) {
      const premium = data?.vsAverage
      compare.push({
        title: t.issuer ?? t.name ?? 'Issuer unavailable',
        rows: [{ label: t.symbol ?? 'Token', value: a.format(data?.price), sub: shortAddress(t.mint) + ' · View token', mint: t.mint }],
        figures: data
          ? [
              ['Against average', pct(premium, true)],
              ['Liquidity', compact(data.liquidity)],
              ['24h volume', compact(data.volume)],
              ['Wallet multiplier', data.multiplier ? '× ' + data.multiplier : 'Unavailable'],
            ]
          : undefined,
        note: data
          ? data.liquidity == null
            ? 'Liquidity is unavailable for this mint.'
            : undefined
          : a.issuers.isLoading
            ? 'Checking this market…'
            : 'Market figures unavailable.',
        credit: a.issuers.data ? credit(a.issuers.data) : undefined,
        retry: !data && a.issuers.isError ? () => void a.issuers.refetch() : undefined,
      })
    }
    sections.push({ name: 'Issuers', panels: compare })
    if (security.assetType === 'stock') {
      const treasury = a.treasury.data?.treasury,
        company = treasury?.value
      sections.push({
        name: 'Treasury',
        panels: [
          {
            title: company?.company ?? security.name,
            note: company
              ? 'Crypto holdings reported for ' +
                company.symbol +
                '. These belong to the company. Buying an issuer token does not transfer them.'
              : a.treasury.isLoading
                ? 'Checking public disclosures…'
                : a.treasury.isError
                  ? 'Company holdings could not be checked.'
                  : 'No matching public treasury record.',
            figures: company
              ? [
                  ['Total reported', compact(company.total)],
                  ['Assets', number(company.holdings.length)],
                ]
              : undefined,
            rows: company?.holdings.map((h) => ({
              label: h.coin.replaceAll('-', ' '),
              value: compact(h.usd),
              sub:
                tokenAmount(h.amount, locale) +
                ' units' +
                (h.change != null ? ' · 30d change ' + (h.change > 0 ? '+' : '') + tokenAmount(h.change, locale) : ''),
            })),
            credit: treasury ? credit(treasury, false) : undefined,
            retry: a.treasury.isError ? () => void a.treasury.refetch() : undefined,
          },
        ],
      })
    }
  }
  const overview: ResearchPanel[] = []
  if (f?.found) {
    const pools = f.pools ?? [],
      selected = pools.find((p) => p.address === pool)
    const ranked = pools.slice().sort((x, y) => (y.liquidity ?? -1) - (x.liquidity ?? -1))
    const best = selected ?? ranked[0]
    const authority = (address?: string | null) => (!f.authoritiesChecked ? 'Unavailable' : address ? 'Active' : 'Revoked')
    const tokenCredit = { at: a.tokenAt, stale: a.tokenStale, chain: true }
    overview.push({
      title: 'Token check',
      figures: [
        ['Liquidity', compact(f.liquidity)],
        ['24h volume', compact(f.volume24h)],
        ['Holders', number(f.holders)],
        ['Top 10 share', pct(f.top10)],
      ],
      rows: [
        { label: 'Developer share', value: pct(f.developerHolding) },
        { label: 'Oldest listed pool', value: f.oldestPool ? ago(f.oldestPool, locale) : 'Unavailable' },
        {
          label: 'Mint authority',
          value: authority(f.mintAuthority),
          sub: 'Permission to create additional tokens',
          address: f.mintAuthority ?? undefined,
        },
        {
          label: 'Freeze authority',
          value: authority(f.freezeAuthority),
          sub: 'Permission to freeze accounts',
          address: f.freezeAuthority ?? undefined,
        },
        { label: 'Wallet multiplier', value: f.multiplier ? '× ' + f.multiplier : 'Unavailable', sub: 'Applied to token balances' },
        {
          label: 'Honeypot check',
          value:
            f.honeypot === true || f.honeypot === 'true'
              ? 'Flagged'
              : f.honeypot === false || f.honeypot === 'false'
                ? 'Not flagged'
                : 'Unavailable',
        },
      ],
      note: 'Review the mint and pool before trading. These checks cannot establish that a token is safe.',
      credit: tokenCredit,
    })
    if (pools.length || pool)
      overview.push({
        title: 'Solana pools',
        note: pool && !selected ? 'The selected pool is outside the returned list. Check the address before trading.' : undefined,
        rows: [
          ...(pool && !selected ? [{ label: 'Selected pool', address: pool }] : []),
          ...ranked.map((p) => ({
            label: p.name,
            value: compact(p.liquidity),
            sub: [p === selected ? 'Selected' : null, p.dex?.name, 'Liquidity', p.createdAt ? ago(p.createdAt, locale) : null]
              .filter(Boolean)
              .join(' · '),
            address: p.address ?? undefined,
            logo: p.dex?.logo,
          })),
        ],
        credit: tokenCredit,
      })
    const flow = a.flow.data?.value
    const buyers = best?.buyers24h,
      sellers = best?.sellers24h
    const total = f.buys24h != null && f.sells24h != null ? f.buys24h + f.sells24h : null
    const trades = (flow?.largestSells ?? []).concat(flow?.largestBuys ?? []).sort((l, r) => r.usd - l.usd)
    const activity: ResearchPanel[] = [
      {
        title: 'Trades · 24h',
        note: 'Buy and sell counts cover the listed pools. Wallet counts are for one pool only.',
        split: total && f.buys24h != null && f.sells24h != null ? { buys: f.buys24h, sells: f.sells24h } : undefined,
        figures: [
          ['Buys', number(f.buys24h)],
          ['Sells', number(f.sells24h)],
        ],
        rows: best
          ? [
              {
                label: best.name,
                value: best === selected ? 'Selected' : 'Most liquid listed',
                sub: [best.dex?.name, shortAddress(best.address)].filter(Boolean).join(' · '),
              },
              { label: 'Distinct buyers', value: number(buyers) },
              { label: 'Distinct sellers', value: number(sellers) },
            ]
          : undefined,
        credit: tokenCredit,
      },
      {
        title: 'Large trades',
        note: flow
          ? flow.total
            ? number(flow.total) + ' trades over US$500 in the last 24 hours of the returned feed. Up to three of each side shown.'
            : 'No trades above US$500 in the last 24 hours of the returned feed.'
          : a.flow.isLoading
            ? 'Checking recent trades…'
            : 'Recent trades unavailable.',
        figures: flow?.total
          ? [
              ['Bought', compact(flow.buys)],
              ['Sold', compact(flow.sells)],
            ]
          : undefined,
        rows: trades.map((t) => ({
          label: t.side === 'sell' ? 'Sell' : 'Buy',
          value: compact(t.usd),
          sub: t.dex + ' · ' + dateTime(t.time, locale),
          href: /^[A-Za-z0-9]{80,90}$/.test(t.signature) ? 'https://explorer.solana.com/tx/' + t.signature : undefined,
        })),
        credit: a.flow.data ? { ...credit(a.flow.data), at: a.flow.data.fetchedAt } : undefined,
        retry: a.flow.isError ? () => void a.flow.refetch() : undefined,
      },
    ]
    const points = a.trend.data?.value.points ?? [],
      start = points[0],
      end = points.at(-1)
    const trend = start && end && start[1] > 0 && start[0] !== end[0] ? pct(((end[1] - start[1]) * 100) / start[1], true) : 'Unavailable'
    const top = a.holders.data?.value.holders ?? []
    const holders: ResearchPanel[] = [
      {
        title: 'Holder trend · 30 days',
        note:
          start && end
            ? number(points.length) + ' observations · ' + dateTime(start[0], locale) + ' – ' + dateTime(end[0], locale)
            : a.trend.isLoading
              ? 'Checking holder history…'
              : 'Holder history unavailable.',
        figures: [
          ['Latest count', number(end?.[1] ?? f.holders)],
          ['Change over sample', trend],
        ],
        points,
        credit: a.trend.data ? credit(a.trend.data) : undefined,
        retry: a.trend.isError ? () => void a.trend.refetch() : undefined,
      },
      {
        title: 'Largest holders',
        note: top.length
          ? 'Wallet share of total supply. An unlabelled address may be a pool, an exchange or an individual.'
          : a.holders.isLoading
            ? 'Loading holders…'
            : 'No holder breakdown available.',
        rows: top.slice(0, 5).map((h) => ({
          label: h.label || shortAddress(h.address),
          address: h.address,
          value: pct(h.percentage),
          share: h.percentage ?? undefined,
        })),
        credit: a.holders.data ? credit(a.holders.data) : undefined,
        retry: a.holders.isError ? () => void a.holders.refetch() : undefined,
      },
    ]
    sections.push({ name: 'Trades', panels: activity }, { name: 'Holders', panels: holders })
  } else if (a.tokenFailed) overview.push({ title: 'Solana markets', note: 'Solana market data unavailable.' })
  if (a.listing)
    overview.push({
      title: 'Global market',
      figures: [
        ['Market cap', compact(a.listing.marketCap)],
        ['24h volume', compact(a.listing.volume)],
      ],
      credit: { at: a.listing.updatedAt ?? a.at, stale: a.listingStale },
    })
  if (overview.length) sections.unshift({ name: 'Market', panels: overview })
  if (a.newsId) {
    const data = a.news.data
    const items = data?.value.items ?? []
    sections.push({
      name: 'News',
      panels: [
        {
          title: 'Latest from CoinGecko',
          note: items.length
            ? (a.security ? 'Coverage for ' + a.newsId + '. ' : '') +
              'News can provide context for a move without establishing its cause.' +
              (data?.value.partial ? ' Some sources are unavailable.' : '')
            : a.news.isLoading
              ? 'Checking for updates…'
              : a.news.isError
                ? 'News is unavailable.'
                : 'No matching updates in the last 30 days.',
          rows: items.map((story) => ({
            label: story.title,
            href: story.url ?? undefined,
            sub: story.source + ' · ' + dateTime(story.posted, locale),
          })),
          credit: data ? credit(data, false) : undefined,
          retry: a.news.isError ? () => void a.news.refetch() : undefined,
        },
      ],
    })
  }
  return sections
}
