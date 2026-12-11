/**
 * Every product number in one place (plan §5). Never inline these elsewhere.
 */

const SECOND_MS = 1_000
const MINUTE_MS = 60 * SECOND_MS

// Requests and quotes
export const RATE_LOCK_MS = 15 * MINUTE_MS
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

// Market data
export const LIVE_PRICE_TOKEN_CAP = 10
export const JUPITER_RPS = 1

// Solana
export const TX_MAX_BYTES = 1_232
export const TX_MAX_ACCOUNTS = 64

// Mints that aren't per-cluster
export const SKR_MINT = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'

// CoinGecko attribution (rendered beside every block of its data)
export const COINGECKO_CREDIT_URL = 'https://www.coingecko.com/en/api?utm_source=longtail&utm_medium=referral'
