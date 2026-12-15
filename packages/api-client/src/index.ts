/**
 * The typed client for Kanjo's API (Hono RPC). Routes, inputs and answers come from the API's own
 * types, compiled ahead into `dist/` by `npm run build -w @kanjo/api-client`, so the web and mobile
 * apps type-check against declarations and never against the server's sources.
 */
import { hc } from 'hono/client'

import type { AppType } from '../../../apps/api/src/app'

import { Unreachable } from './problems'

// Assigned once so the compiler works the client's type out at build time.
const client = hc<AppType>('')
export type ApiClient = typeof client

export const hcWithType = (...args: Parameters<typeof hc>): ApiClient => hc<AppType>(...args)

export interface ApiClientOptions {
  /** The session's bearer token, read before each call; null when signed out. */
  token?: () => string | null | undefined | Promise<string | null | undefined>
  fetch?: typeof fetch
  /** The server no longer accepts this session token: it ended or was signed out elsewhere. */
  onSignedOut?: (token: string) => void
}

/** A client for `baseUrl` that sends the session token when there is one. */
export function createApiClient(baseUrl: string, options: ApiClientOptions = {}): ApiClient {
  // Read at call time: React Native and tests may replace the global fetch after this module loads.
  const send = (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) =>
    (options.fetch ?? globalThis.fetch)(input, init).then(
      (response) => {
        const sent = response.status === 401 ? new Headers(init?.headers).get('Authorization') : null
        if (sent) options.onSignedOut?.(sent.replace('Bearer ', ''))
        return response
      },
      (error: unknown) => {
        // A cancelled call stays an AbortError, which TanStack Query expects.
        if ((error as { name?: unknown }).name === 'AbortError') throw error
        throw new Unreachable(error)
      },
    )
  return hcWithType(baseUrl, {
    fetch: send,
    headers: async (): Promise<Record<string, string>> => {
      const token = await options.token?.()
      return token ? { Authorization: `Bearer ${token}` } : {}
    },
  })
}

export { DetailedError, parseResponse } from 'hono/client'
export type { InferRequestType, InferResponseType } from 'hono/client'

export { Unreachable, sayProblem } from './problems'
export { apiProblem, createQueries, QUERY_ROOTS, shouldRetry, type ApiProblem, type Queries } from './queries'
export { askTestPayer, testBill, TEST_PAYER_USDC, useDrip, useFaucet, useKeptTestWallet, useSwapsHere, welcomeWallet } from './desk'
export { useSwapAssets, useAssetBalance, useDiscovery, useInstrument } from './discovery'
export { useBillEntry, useLiveBill, type Bill } from './bills'
export { useRequestCosts } from './bills'
export { useSplit, useSplitDraft, createSplitBills, saveSplit, splitMessage, splitProblem, splitSummary, type SplitDraft } from './split'
export { usePayment, useReceipt, receiptDetails, spent, type SignPayment } from './payments'
export { ACTIVITY_FILTERS, EXPORT_RANGES, useActivity, paymentCsv } from './activity'
export { useScanner } from './scan'

export { useCredits } from './review'

export { useRefundReceipt, refundDetails, useRefund, type RefundPart } from './refunds'
export { useSwapPayment } from './swap-payment'
export {
  useShop,
  useCheckout,
  counterCard,
  shopTitles,
  saleTime,
  counterPrice,
  SALES_FILTERS,
  saleFilterNames,
  type PendingShopAction,
} from './counters'
export { useSend } from './send'
export { useFunding } from './funding'
export { useCashOut } from './cash-out'
export { useCheckPicker, useTokenCheck, marketPanels, type ResearchSection, type ResearchPanel, type Instrument } from './market-panels'
export { useTrade, useTradeAssets, newTrade, parseTrade, tradeDetails, type Side } from './trade'
export { useBaskets, type SavedBasket, type Stock } from './baskets'
export { useBasketOrder, basketActions, type OrderProps } from './basket-order'
export {
  useLoanHistory,
  useLoanTicket,
  useLoanVaults,
  useLoans,
  loanTerms,
  loanModes,
  loanLabels,
  newLoanDraft,
  parseLoanDraft,
  showUsdc,
  type StockVault,
  type LoanProps,
} from './loans'
export { useRecentLoans } from './loans'
export { alertLink, useAlerts, useTradeOrigin, describeAlert, alertValue, type AlertCenter, type AlertSeed } from './alerts'
