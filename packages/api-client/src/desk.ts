import {
  CLUSTERS,
  FUND_DECIMALS,
  SOL_MINT,
  TEST_FUND_MINTS,
  TEST_FUNDS_POLL_MS,
  estimatedPaymentCost,
  formatUnits,
  fundSub,
  fundsReady,
  testFundLines,
  tokenAmount,
  type ClusterId,
  type FiatCurrency,
  type TestFund,
} from '@kanjo/domain'
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { parseResponse } from 'hono/client'

import type { ApiClient } from './index'
import type { Queries } from './queries'

/** What Kanjo's Devnet test desk swaps, by Mainnet mint. Empty when it is closed. */
export const deskQuery = (api: ApiClient) => ({
  queryKey: ['desk'] as const,
  queryFn: () => parseResponse(api.v1.funding.desk.$get()),
  staleTime: 5 * 60_000,
})

/** What can be swapped on this network: any pair with a route on Mainnet, the test desk's list on Devnet. */
export function useSwapsHere(desk: ReturnType<typeof deskQuery>, cluster: ClusterId) {
  const devnet = cluster === 'devnet'
  const answer = useQuery({ ...desk, enabled: devnet })
  const mints = devnet ? new Set(answer.data?.assets.map((asset) => asset.mint)) : undefined
  return {
    checking: devnet && answer.isPending,
    open: !mints || mints.size > 0,
    has: (mint: string) => !mints || mints.has(mint),
    mints,
    /** Its ticker and logo, known before CoinGecko's full page on the token has loaded. */
    label: (mint: string) => answer.data?.assets.find((asset) => asset.mint === mint),
  }
}

/** The balances change again as the first payment lands, a few seconds after the stocks. */
const LANDS_MS = [5_000, 10_000, 20_000]
async function refreshAsItLands(client: QueryClient, wallet: string) {
  const refresh = () =>
    Promise.all([
      ...['holdings', 'swap-history', 'activity'].map((key) => client.invalidateQueries({ queryKey: [key, 'devnet', wallet] })),
      client.invalidateQueries({ queryKey: ['paymentCosts'] }),
    ])
  for (const wait of LANDS_MS) setTimeout(() => void refresh(), wait)
  await refresh()
}

/**
 * A wallet's first visit to Devnet: test stocks, a little SOL and a first payment. Safe to call again,
 * since the server gives once per wallet. True when the wallet now has something to try Kanjo with.
 */
export async function welcomeWallet(api: ApiClient, client: QueryClient, wallet: string) {
  const got = await parseResponse(api.v1.funding.welcome.$post({ json: { wallet } }))
  // Home is already on screen behind the drawer; it should never show the empty wallet from a moment ago.
  await refreshAsItLands(client, wallet)
  return got.stocks || got.money || got.held
}

const NOT_STOCKS: readonly string[] = [SOL_MINT, CLUSTERS.mainnet.usdcMint, CLUSTERS.devnet.usdcMint]
/**
 * A test wallet never asks to be signed in or filled: opening Home does both, for one made before the
 * stocks existed, one whose first money didn't come, or one whose session ended. `lines` are its
 * holdings, and `signIn` signs with the key this device keeps. True while the stocks and money arrive.
 */
export function useKeptTestWallet({
  api,
  desk,
  wallet,
  signed,
  lines,
  signIn,
}: {
  api: ApiClient
  desk: ReturnType<typeof useSwapsHere>
  /** Null for a person's own wallet: nothing here touches one. */
  wallet: string | null
  signed: boolean
  lines: readonly { mint: string; shown: string | null }[]
  signIn: () => Promise<unknown>
}) {
  const client = useQueryClient()
  const bare = desk.open
    ? !lines.some((line) => desk.has(line.mint) && !NOT_STOCKS.includes(line.mint))
    : lines.every((line) => !Number(line.shown))
  const keep = useQuery({
    queryKey: ['test-wallet', wallet, signed, bare],
    enabled: !!wallet && !desk.checking && (!signed || bare),
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      if (!signed) await signIn()
      return bare && wallet ? welcomeWallet(api, client, wallet) : true
    },
  })
  return bare && keep.isFetching
}

/**
 * One tap asks the faucet for both test tokens, and finishes once the first of them should have landed.
 * An `empty` wallet gets the whole welcome instead, stocks too.
 */
export function useDrip({
  api,
  wallet,
  empty = false,
  signIn,
}: {
  api: ApiClient
  wallet: string
  empty?: boolean
  signIn?: () => Promise<unknown>
}) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      await signIn?.()
      const tokens: TestFund[] = ['usdc', 'sol']
      if (empty && (await welcomeWallet(api, client, wallet).catch(() => false))) return tokens
      const answers = await Promise.allSettled(
        tokens.map((token) => parseResponse(api.v1.funding['test-money'].$post({ json: { wallet, token } }))),
      )
      const sent = tokens.filter((_, i) => answers[i]?.status === 'fulfilled')
      const failed = answers.find((answer) => answer.status === 'rejected')
      if (failed && !sent.length) throw failed.reason
      await new Promise((resolve) => setTimeout(resolve, 3_000))
      await refreshAsItLands(client, wallet)
      return sent
    },
  })
}

/** The Devnet faucet's two lines, read again every few seconds while it is open, and its one button. */
export function useFaucet({
  api,
  queries,
  wallet,
  locale,
  online,
}: {
  api: ApiClient
  queries: Queries
  wallet: string
  locale: string
  online: boolean
}) {
  const funding = useQuery(queries.devnetFunding())
  const need = estimatedPaymentCost(funding.isError ? undefined : funding.data?.rentLamports)
  const holdings = useQuery({
    ...queries.holdings('devnet', wallet),
    refetchInterval: TEST_FUNDS_POLL_MS,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  })
  const checked = !!holdings.data && !holdings.data.stale && !holdings.isError && online && holdings.isFetchedAfterMount
  const latest = checked ? holdings.data.value.holdings : undefined
  // What it held when the faucet opened: only more than that "arrived".
  const [first, setFirst] = useState<typeof latest>()
  if (latest && !first) setFirst(latest)
  const lines = testFundLines(latest, first ?? latest, need)
  const empty = checked && lines.usdc.state === 'none' && lines.sol.state === 'none'
  const drip = useDrip({ api, wallet, empty })
  // What it held when asked: sent money stays "on its way" until more than that shows.
  const [asked, setAsked] = useState<Record<TestFund, bigint> | null>(null)
  const coming = (which: TestFund) => drip.isPending || (!!drip.data?.includes(which) && checked && asked?.[which] === lines[which].held)
  const coins = useQuery(queries.rates()).data?.value.coins
  const row = (which: TestFund) => ({
    which,
    symbol: which === 'sol' ? 'SOL' : 'USDC',
    title: which === 'sol' ? 'Devnet SOL' : 'Test USDC',
    image: latest?.find((item) => item.mint === TEST_FUND_MINTS[which])?.image ?? coins?.[which === 'sol' ? 'solana' : 'usd-coin']?.image,
    amount: checked ? tokenAmount(formatUnits(lines[which].held, FUND_DECIMALS[which]), locale, { max: 4 }) : '…',
    sub: coming(which) ? 'On its way…' : fundSub(which, lines[which], locale, need),
  })
  return {
    rows: [row('usdc'), row('sol')],
    ready: checked && fundsReady(lines.sol, lines.usdc),
    /** The balances can't be read right now. */
    blind: !checked && !holdings.isFetching,
    drip: {
      isPending: drip.isPending,
      isSuccess: drip.isSuccess,
      error: drip.error,
      mutate: () => {
        setAsked({ usdc: lines.usdc.held, sol: lines.sol.held })
        drip.mutate()
      },
    },
  }
}

/** A small bill from Kanjo's test café, for someone with nobody to pay yet. Answers its id. */
export const testBill = (api: ApiClient, currency: FiatCurrency) =>
  parseResponse(api.v1.funding['test-bill'].$post({ json: { currency } })).then((bill) => bill.id)

/** The most the test payer covers on one bill, in USDC's smallest unit. */
export const TEST_PAYER_USDC = 2_000_000n
/** Kanjo's test payer pays this bill, so one person can see both sides. */
export const askTestPayer = (api: ApiClient, id: string) => parseResponse(api.v1.funding['test-payer'].$post({ json: { id } }))
