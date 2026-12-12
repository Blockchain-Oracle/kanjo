import { describe, expect, it } from 'vitest'
import { CLUSTERS } from './clusters'
import { SOL_MINT } from './constants'
import type { DiscoveryStock } from './discovery'
import type { HoldingView } from './portfolio'
import { swapAmount, swapAssets } from './swap-assets'

const usdc = CLUSTERS.mainnet.usdcMint
const nvda = 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh'
const ondo = 'gEGtLTPNQ7jcg25zTetkbmF7teoDLcrfTnQfmn2ondo'
const other = 'NVDAVuiB7hwd3m5Wa1JuHNovPaPG6BH1QNztbKFxNjv'
const stock: DiscoveryStock = {
  id: 'nvidia',
  name: 'NVIDIA',
  symbol: 'NVDA',
  image: null,
  assetType: 'stock',
  market: { price: null, change24h: null },
  solana: [
    { mint: nvda, id: 'nvidia-xstock', issuer: 'xStocks', name: null, symbol: 'NVDAx' },
    { mint: ondo, id: 'nvidia-ondo', issuer: 'Ondo Finance', name: null, symbol: 'NVDAon' },
  ],
}

function holding(mint: string, shown: string, valueUsd: number | null) {
  return {
    mint,
    raw: '1',
    decimals: 9,
    shown,
    matchesRpc: true,
    tradeSource: true,
    multiplier: '1',
    symbol: 'SOL',
    name: 'Token',
    image: null,
    coinId: null,
    priceUsd: null,
    priceSource: null,
    priceAt: null,
    valueUsd,
    devnetToken: false,
  } satisfies HoldingView & { tradeSource: boolean; multiplier: string }
}

const catalog = {
  source: 'fixed',
  coins: [
    { id: 'usd-coin', name: 'USD Coin', symbol: 'USDC' },
    { id: 'solana', name: 'Solana', symbol: 'SOL' },
  ],
  stocks: [stock],
  markets: [{ id: 'nvidia-xstock', name: 'Nvidia xStock', symbol: 'NVDAx' }],
  locale: 'en-US',
  query: '',
  paying: true,
  pricesStale: false,
}

describe('Swap asset picker', () => {
  it('ranks by holding value across issuers and crypto, ahead of unpriced holdings and discovery results', () => {
    const rows = swapAssets({
      ...catalog,
      currentMint: usdc,
      holdings: [holding(other, '500', null), holding(usdc, '60', 60), { ...holding(ondo, '0.5', 90), multiplier: '10' }],
    })
    expect(rows.map((a) => a.mint)).toEqual([ondo, usdc, other, SOL_MINT])
    expect(rows[0]).toMatchObject({ name: 'NVIDIA', issuer: 'Ondo Finance', balance: '0.50', usd: 'US$90.00' })
    expect(rows[2]?.usd).toBeUndefined()
    expect(rows[2]?.issuer).toBe('NVDA…xNjv')
    expect(rows[3]?.balance).toBeUndefined() // an unrelated mint with the same symbol is not SOL
  })

  it('keeps the held issuer and still honors an explicit query for another issuer or mint', () => {
    const lookup = (query: string) => swapAssets({ ...catalog, query, holdings: [holding(ondo, '1', 160)] })
    expect(lookup('Nvidia').map((a) => a.mint)).toEqual([ondo])
    expect(lookup(ondo).map((a) => a.mint)).toEqual([ondo])
    expect(lookup('NVDAx').map((a) => a.mint)).toEqual([nvda])
    expect(lookup('NVDAx')[0]?.balance).toBeUndefined()
    expect(swapAssets({ ...catalog, source: usdc }).map((a) => a.mint)).toEqual([SOL_MINT, nvda])
  })

  it('keeps the selected issuer visible while excluding the opposite leg and its market alias', () => {
    const rows = swapAssets({ ...catalog, currentMint: ondo, source: usdc, markets: [...catalog.markets, ...catalog.coins] })
    expect(rows.map((row) => row.mint)).toEqual([SOL_MINT, ondo])
    expect(rows.every((row) => row.balance == null)).toBe(true)
  })

  it('uses only the swap source for pay, and aggregates by mint for receive', () => {
    const holdings = [holding(usdc, '1.1', 1.1), { ...holding(usdc, '2.4', 2.4), tradeSource: false }]
    expect(swapAssets({ ...catalog, holdings })[0]).toMatchObject({ balance: '1.10', usd: 'US$1.10' })
    expect(swapAssets({ ...catalog, holdings, paying: false })[0]).toMatchObject({ balance: '3.50', usd: 'US$3.50' })
    expect(swapAssets({ ...catalog, holdings, source: usdc }).some((a) => a.balance)).toBe(false)
  })

  it('skips zero, unverified and Devnet balances. A stale price cannot hide a valid holding or display a dollar figure', () => {
    const holdings = [
      { ...holding(usdc, '0', 0), raw: '0' },
      { ...holding(ondo, '1', 500), matchesRpc: false },
      holding(CLUSTERS.devnet.usdcMint, '1', 1),
      holding(SOL_MINT, '0.000000001', 0.00000006),
    ]
    const rows = swapAssets({ ...catalog, holdings, pricesStale: true })
    expect(rows.filter((a) => a.balance).map((a) => a.mint)).toEqual([SOL_MINT])
    expect(rows[0]?.balance).toBe('<0.000001')
    expect(rows[0]?.usd).toBeUndefined()
    expect(swapAssets({ ...catalog, holdings })[0]?.usd).toBe('<US$0.01')
  })
})

it('keeps tiny swap figures legible without rounding balances up or changing base units', () => {
  expect(swapAmount('0.03224982')).toBe('0.0322')
  expect(swapAmount('0.0061287')).toBe('0.00612')
  expect(swapAmount('0.000000001')).toBe('0.000000001')
  expect(swapAmount('00.000000001')).toBe('00.000000001')
  expect(swapAmount('1.0000000000')).toBe('1')
  expect(swapAmount('99999999999999999999.999999')).toBe('99999999999999999999.9999')
  expect(swapAmount('')).toBe('')
})
