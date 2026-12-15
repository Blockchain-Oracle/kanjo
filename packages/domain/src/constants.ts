/**
 * Every product number in one place (plan §5). Never inline these elsewhere.
 */

import { CLUSTERS } from './clusters'

export const SECOND_MS = 1_000
export const MINUTE_MS = 60 * SECOND_MS
export const HOUR_MS = 60 * MINUTE_MS
export const DAY_MS = 24 * HOUR_MS

// Requests and quotes
export const RATE_LOCK_MS = 15 * MINUTE_MS
/**
 * The oldest CoinGecko rate a new request may be priced from. Separate from the 15-minute lock:
 * the lock is how long a priced request holds; this is how old the price may be when it's set.
 * `/simple/price` refreshes every 20 s on CoinGecko's side, so 5 minutes only trips when CoinGecko
 * itself is behind or unreachable, and then no request is priced (Codex pre-mortem S01 #2).
 */
export const RATE_MAX_AGE_MS = 5 * MINUTE_MS
/** A source time this far ahead of our clock is accepted (clock skew); further is refused. */
export const RATE_FUTURE_SKEW_MS = 60 * SECOND_MS
export const QUOTE_TTL_MS = 15 * SECOND_MS
export const SLIPPAGE_BPS = 50
export const PRICE_CHECK_WARN_PCT = -2
export const AMOUNT_MAX_DIGITS = 9
export const AMOUNT_DEBOUNCE_MS = 300

// Fee cover (Kora). The daily budget is set from the funding Abu chooses, in the API's config.
export const COVER_PER_WALLET_PER_DAY = 20

// Card providers
export const COINBASE_TRIAL_MAX_USD = 5
export const COINBASE_TRIAL_MAX_TX = 25
export const MOONPAY_TEST_DELIVERY_RATIO = 1 / 100

// Stock baskets
export const BASKET_MAX_LEGS = 5
export const BASKET_MIN_LEG_USD = 1
export const REBALANCE_DRIFT_PTS = 2
export const REBALANCE_MIN_USD = 1

// Borrowing (Jupiter Lend)
export const HEALTH_WARN = 0.35
export const HEALTH_DANGER = 0.15
export const LOAN_ALERT_BUFFERS_PCT = [20, 10, 5] as const

// Market data (context/06-seeker-research/performance-research.md § "Server TTLs matched to CoinGecko's cache").
// Never faster than CoinGecko refreshes; each value is how long our copy counts as fresh.
export const CACHE_TTL_MS = {
  /** `/simple/price`, coins in USD and the 8 currencies (CoinGecko: 20 s). */
  prices: 30 * SECOND_MS,
  /** `/onchain/simple/.../token_price` for tracked mints (CoinGecko: real time; never under 10 s). */
  onchainPrices: 30 * SECOND_MS,
  /** `/coins/markets` lists and sparklines (CoinGecko: 30 s). */
  markets: 5 * MINUTE_MS,
  /** `/exchange_rates` (CoinGecko: 60 s). */
  fx: 10 * MINUTE_MS,
  /** `market_chart` by span: 5-minute points for a day, hourly to 90 days, daily beyond. */
  chart1d: 5 * MINUTE_MS,
  chart30d: HOUR_MS,
  chart1y: 12 * HOUR_MS,
  /** `/rwas/{id}` (stocks, funds, treasuries). */
  rwa: 30 * MINUTE_MS,
  /** Token check: `tokens/{mint}` with pools, `pools/multi`. */
  token: 10 * MINUTE_MS,
  /** Token info: GT score, authorities, holder count. */
  tokenInfo: HOUR_MS,
  /** Top holders. */
  holders: 30 * MINUTE_MS,
  /** Wallet PnL (`/onchain/wallets/{address}/pnl`). */
  pnl: 10 * MINUTE_MS,
  /** `/coins/list?include_platform=true` (every coin's Solana mint). */
  coinsList: DAY_MS,
  /** Exchange logos. */
  logos: 7 * DAY_MS,
  /** Token-2022 mint config (multiplier schedule, extensions). The multiplier itself is applied at read time. */
  mintConfig: 10 * MINUTE_MS,
  /** Wallet holdings from our RPC (Helius), per cluster and owner. */
  holdings: 20 * SECOND_MS,
  /** Account kind and send checks. */
  account: MINUTE_MS,
  /** Seeker Genesis Token check (Mainnet). */
  seeker: 10 * MINUTE_MS,
  /** CoinGecko's `/key` usage read. */
  usage: HOUR_MS,
} as const

/** The hot set's timers pause when nothing has asked for their data for this long. */
export const HOT_SET_IDLE_MS = 5 * MINUTE_MS
/** About what the Analyst key allows per day to 31 Dec (499,841 left on 11 Dec over ~20.4 days). */
export const DAILY_CALL_TARGET = 24_500
/** Below this share of the remaining allowance, discretionary work stops; request rates keep working. */
export const BUDGET_RESERVE_SHARE = 0.05
/** The most the budget guard stretches timers and on-demand TTLs. */
export const BUDGET_MAX_STRETCH = 8
/** CoinGecko batch sizes on Analyst: ids per `/simple/price`, mints per on-chain price, per `multi` call. */
export const CG_SIMPLE_PRICE_MAX_IDS = 515
export const CG_ONCHAIN_PRICE_MAX_MINTS = 100
export const CG_MULTI_MAX_ADDRESSES = 50
/** A CoinGecko WebSocket message costs a tenth of a credit. */
export const CG_SOCKET_CREDIT_PER_MESSAGE = 0.1

export const LIVE_PRICE_TOKEN_CAP = 10
/** The CoinGecko socket closes this long after the last viewer leaves. */
export const LIVE_IDLE_CLOSE_MS = MINUTE_MS
export const JUPITER_RPS = 1
/** Jupiter's queue refuses new work past this many waiting calls (about this many seconds of wait). */
export const JUPITER_QUEUE_MAX = 20
/** Each xStock's route answer counts this long; the sweep asks one stock this often. */
export const ROUTE_CHECK_TTL_MS = 30 * MINUTE_MS
export const ROUTE_SWEEP_GAP_MS = 4 * SECOND_MS

// Sessions (Sign In With Solana)
export const SIWS_NONCE_TTL_MS = 10 * MINUTE_MS
export const SIWS_CLOCK_SKEW_MS = 2 * MINUTE_MS
export const SESSION_TTL_MS = 30 * DAY_MS

// Realtime hub
export const WS_MAX_CHANNELS_PER_SOCKET = 20
export const WS_MAX_SOCKETS_PER_IP = 10
export const WS_MAX_MESSAGE_BYTES = 2_048
/** A socket whose unsent buffer passes this is too slow and is closed. */
export const WS_MAX_BUFFERED_BYTES = 256 * 1_024
export const WS_PING_MS = 30 * SECOND_MS

// Solana
export const TX_MAX_BYTES = 1_232
export const TX_MAX_ACCOUNTS = 64

// Mints that aren't per-cluster
export const SKR_MINT = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'

// Attribution, as CoinGecko's guide sets it (brand.coingecko.com/resources/attribution-guide, read 12 Dec):
// "Price data by CoinGecko" links to www.coingecko.com, on-chain data to www.geckoterminal.com, each with the
// optional referral UTM naming the project. Shown right under every block of their data.
export const COINGECKO_CREDIT_URL = 'https://www.coingecko.com/?utm_source=kanjo&utm_medium=referral'
export const GECKOTERMINAL_CREDIT_URL = 'https://www.geckoterminal.com/?utm_source=kanjo&utm_medium=referral'

/** Wrapped SOL's mint; the API reports native SOL under it. */
export const SOL_MINT = 'So11111111111111111111111111111111111111112'

/** Devnet test funds (S02 check 27): Solana's faucet for SOL, Circle's for Devnet USDC. */
export const FAUCETS = {
  sol: 'https://faucet.solana.com/',
  usdc: 'https://faucet.circle.com/',
} as const

/** How often the test-funds screen re-reads the wallet while it is open. */
export const TEST_FUNDS_POLL_MS = 5 * SECOND_MS

/** Mainnet mints that are coins in the rates feed. */
export const JUP_MINT = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
/** Backed's stock tokens that start a test wallet (funding/welcome.ts). */
export const NVDAX_MINT = 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh'
export const SPYX_MINT = 'XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W'
export const TSLAX_MINT = 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB'
export const MAINNET_COINS: Readonly<Record<string, string>> = {
  [CLUSTERS.mainnet.usdcMint]: 'usd-coin',
  [SOL_MINT]: 'solana',
  [JUP_MINT]: 'jupiter-exchange-solana',
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: 'bonk',
  [SKR_MINT]: 'seeker',
}
