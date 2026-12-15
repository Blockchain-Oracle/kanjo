/**
 * Kanjo's tables. Rules that hold for every money row (PLAN §2.1–2.2, S01 pre-mortem #1):
 * - every money row carries `cluster`, and a child row references its parent by `(id, cluster)`,
 *   so a Devnet attempt can never point at a Mainnet request;
 * - token amounts are `numeric(20,0)` read as bigint (a u64 never passes through a float);
 * - Postgres enforces what must never happen twice: one live attempt per request, a signature once
 *   per cluster, one fulfillment per request, one receipt per fulfillment.
 */
import {
  ATTEMPT_STATUSES,
  CLUSTER_IDS,
  FIAT_CURRENCIES,
  REQUEST_STATUSES,
  UNRESOLVED_ATTEMPT_STATUSES,
  type SignInInput,
  type ClusterId,
} from '@kanjo/domain'
import { sql, type SQL } from 'drizzle-orm'
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core'

const at = (name: string) => timestamp(name, { withTimezone: true })
const createdAt = () => at('created_at').notNull().defaultNow()
const updatedAt = () => at('updated_at').notNull().defaultNow()
/** A u64 token amount in base units. */
const u64 = (name: string) => numeric(name, { precision: 20, scale: 0, mode: 'bigint' })

/** `column in ('a', 'b')` from our own constants (literals, never user input). */
function oneOf(column: AnyPgColumn, values: readonly string[]): SQL {
  return sql`${column} in (${sql.raw(values.map((value) => `'${value}'`).join(', '))})`
}

export const cluster = pgEnum('cluster', CLUSTER_IDS)

// ---------- Identity (PLAN §2.6) ----------

/** The wallet is the identity: owner data hangs on the address, so it outlives any session. */
export const wallets = pgTable('wallets', {
  address: text('address').primaryKey(),
  createdAt: createdAt(),
  lastSignInAt: at('last_sign_in_at'),
})

/** A bearer session; only the token's hash is stored. */
export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tokenHash: text('token_hash').notNull().unique(),
    createdAt: createdAt(),
    expiresAt: at('expires_at').notNull(),
    revokedAt: at('revoked_at'),
    lastSeenAt: at('last_seen_at'),
  },
  (t) => [index('sessions_expires_at').on(t.expiresAt)],
)

/** Wallets proved in a session, each by its own SIWS signature. */
export const sessionWallets = pgTable(
  'session_wallets',
  {
    sessionId: uuid('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    wallet: text('wallet')
      .notNull()
      .references(() => wallets.address),
    provedAt: at('proved_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.sessionId, t.wallet] }), index('session_wallets_wallet').on(t.wallet)],
)

/**
 * The exact SIWS input the server issued. Sign-in verifies against this copy and deletes it in the
 * same transaction that creates the session, so a nonce works once (pre-mortem #5).
 */
export const signInNonces = pgTable(
  'sign_in_nonces',
  {
    nonce: text('nonce').primaryKey(),
    cluster: cluster('cluster').notNull(),
    input: jsonb('input').$type<SignInInput>().notNull(),
    /** Set when the input links another wallet to this session. */
    sessionId: uuid('session_id').references(() => sessions.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
    expiresAt: at('expires_at').notNull(),
  },
  (t) => [index('sign_in_nonces_expires_at').on(t.expiresAt)],
)

// ---------- Requests and payments (PLAN §2.2) ----------

/**
 * A request for money, person to person or a shop charge (one shape for both). Amount, rate and
 * reference never change after insert; a trigger in migration 0002 refuses it.
 */
export const requests = pgTable(
  'requests',
  {
    id: text('id').primaryKey(),
    cluster: cluster('cluster').notNull(),
    kind: text('kind').notNull().default('request'),
    ownerWallet: text('owner_wallet')
      .notNull()
      .references(() => wallets.address),
    /** The wallet the USDC goes to. */
    recipient: text('recipient').notNull(),
    label: text('label'),
    fiatCurrency: text('fiat_currency').notNull(),
    fiatMinor: bigint('fiat_minor', { mode: 'bigint' }).notNull(),
    /** Fiat per 1 USDC, the exact decimal CoinGecko gave (`usd-coin` in that currency). */
    rate: text('rate').notNull(),
    rateSource: text('rate_source').notNull(),
    rateSourceAt: at('rate_source_at').notNull(),
    usdcBase: u64('usdc_base').notNull(),
    rounding: text('rounding').notNull().default('up-to-base-unit'),
    /** The reference public key added to every payment, so `getSignaturesForAddress` finds it. */
    reference: text('reference').notNull().unique(),
    status: text('status').notNull().default('open'),
    /** Last successfully inspected finalized signature. Advanced only after every prior page succeeded. */
    reviewCursor: text('review_cursor'),
    reviewedAt: at('reviewed_at'),
    /** Goes up on every change; realtime events carry it so a client drops an older one. */
    version: integer('version').notNull().default(1),
    idempotencyKey: text('idempotency_key'),
    payloadHash: text('payload_hash'),
    expiresAt: at('expires_at').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('requests_id_cluster').on(t.id, t.cluster),
    unique('requests_idempotency').on(t.ownerWallet, t.cluster, t.idempotencyKey),
    index('requests_owner').on(t.ownerWallet, t.cluster, t.createdAt),
    index('requests_status_expires_at').on(t.status, t.expiresAt),
    check('requests_status', oneOf(t.status, REQUEST_STATUSES)),
    check('requests_kind', oneOf(t.kind, ['request', 'charge', 'send'])),
    check('requests_fiat_currency', oneOf(t.fiatCurrency, FIAT_CURRENCIES)),
    check('requests_amounts_positive', sql`(${t.fiatMinor} > 0 or (${t.kind} = 'send' and ${t.fiatMinor} = 0)) and ${t.usdcBase} > 0`),
    check('requests_send_direct', sql`${t.kind} <> 'send' or (${t.ownerWallet} <> ${t.recipient} and ${t.rounding} = 'exact-usdc')`),
    check('requests_idempotency_pair', sql`(${t.idempotencyKey} is null) = (${t.payloadHash} is null)`),
  ],
)

/** A reviewed route is never a live attempt. Unsigned candidates expire without blocking the request. */
export type SwapReview = RaydiumReview | import('../chain/jupiter-payment').JupiterReview
export type RaydiumReview = {
  source: 'raydium'
  via: { mint: string; account: string }
  routeRentLamports: string
  payer: string
  recipient: string
  target: string
  reference: string
  usdcBase: string
  estimate: string
  maximum: string
  impact: number | null
  feeLamports: string
  rentLamports: string
  pools: string[]
  expiresAt: string
}
export const paymentQuotes = pgTable(
  'payment_quotes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    requestId: text('request_id').notNull(),
    cluster: cluster('cluster').notNull(),
    review: jsonb('review').$type<SwapReview>().notNull(),
    message: text('message').notNull(),
    blockhash: text('blockhash').notNull(),
    lastValidBlockHeight: u64('last_valid_block_height').notNull(),
    expiresAt: at('expires_at').notNull(),
  },
  (t) => [
    foreignKey({ name: 'payment_quote_request', columns: [t.requestId, t.cluster], foreignColumns: [requests.id, requests.cluster] }),
    index('payment_quote_expiry').on(t.expiresAt),
  ],
)

/** One try at paying a request: the message the payer signs, its bytes, and its fate. */
export const attempts = pgTable(
  'attempts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    requestId: text('request_id').notNull(),
    cluster: cluster('cluster').notNull(),
    payer: text('payer').notNull(),
    status: text('status').notNull().default('open'),
    /** `usdc`, `swap` or `card`. */
    route: text('route').notNull(),
    /** The token the payer spends, and at most how much (base units). */
    payMint: text('pay_mint'),
    payMaxBase: u64('pay_max_base'),
    swap: jsonb('swap').$type<SwapReview & { quoteId: string }>(),
    /** Stored after Kora signs. Retrying or verifying a wallet signature never calls the node again. */
    sponsor: jsonb('sponsor').$type<{
      address: string
      signature: string
      reason: 'low-sol' | 'seeker'
      feeLamports: string
      rentLamports: string
    }>(),
    /** USDC base units the recipient's account must gain. */
    expectedCreditBase: u64('expected_credit_base').notNull(),
    /** The compiled message (base64) and its SHA-256, so a signed copy can be checked against it. */
    message: text('message'),
    messageHash: text('message_hash'),
    signedTransaction: text('signed_transaction'),
    blockhash: text('blockhash'),
    lastValidBlockHeight: u64('last_valid_block_height'),
    failure: text('failure'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    resolvedAt: at('resolved_at'),
  },
  (t) => [
    unique('attempts_id_cluster').on(t.id, t.cluster),
    foreignKey({ name: 'attempts_request', columns: [t.requestId, t.cluster], foreignColumns: [requests.id, requests.cluster] }),
    uniqueIndex('one_live_attempt').on(t.requestId).where(oneOf(t.status, UNRESOLVED_ATTEMPT_STATUSES)),
    index('attempts_status_updated_at').on(t.status, t.updatedAt),
    check('attempts_status', oneOf(t.status, ATTEMPT_STATUSES)),
    check('attempts_route', oneOf(t.route, ['usdc', 'swap', 'card'])),
  ],
)

/** Every signature we have seen for a request, once per cluster, with what we checked. */
export const signatures = pgTable(
  'signatures',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cluster: cluster('cluster').notNull(),
    signature: text('signature').notNull(),
    requestId: text('request_id').notNull(),
    attemptId: uuid('attempt_id'),
    /** `attempt` (we built it), `hint` (a client told us) or `reference` (found by search). */
    foundBy: text('found_by').notNull(),
    /** Highest commitment seen: `processed`, `confirmed` or `finalized`; null until seen. */
    commitment: text('commitment'),
    slot: bigint('slot', { mode: 'bigint' }),
    blockTime: at('block_time'),
    /** The checked credit: destination account, mint, amount before and after. */
    evidence: jsonb('evidence'),
    error: jsonb('error'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('signatures_cluster_signature').on(t.cluster, t.signature),
    unique('signatures_id_cluster').on(t.id, t.cluster),
    foreignKey({ name: 'signatures_request', columns: [t.requestId, t.cluster], foreignColumns: [requests.id, requests.cluster] }),
    foreignKey({ name: 'signatures_attempt', columns: [t.attemptId, t.cluster], foreignColumns: [attempts.id, attempts.cluster] }),
    index('signatures_request').on(t.requestId),
    check('signatures_found_by', oneOf(t.foundBy, ['attempt', 'hint', 'reference'])),
    check('signatures_commitment', sql`${t.commitment} is null or ${oneOf(t.commitment, ['processed', 'confirmed', 'finalized'])}`),
  ],
)

/** The one payment that settled a request (finalized and checked). */
export const fulfillments = pgTable(
  'fulfillments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    requestId: text('request_id').notNull().unique(),
    cluster: cluster('cluster').notNull(),
    signatureId: uuid('signature_id').notNull().unique(),
    creditedBase: u64('credited_base').notNull(),
    finalizedAt: at('finalized_at').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique('fulfillments_id_cluster').on(t.id, t.cluster),
    foreignKey({ name: 'fulfillments_request', columns: [t.requestId, t.cluster], foreignColumns: [requests.id, requests.cluster] }),
    foreignKey({ name: 'fulfillments_signature', columns: [t.signatureId, t.cluster], foreignColumns: [signatures.id, signatures.cluster] }),
  ],
)

/** The receipt as issued, frozen: amounts, rate, rounding, payer, signature, cluster. */
export const receipts = pgTable(
  'receipts',
  {
    id: text('id').primaryKey(),
    cluster: cluster('cluster').notNull(),
    requestId: text('request_id').notNull(),
    fulfillmentId: uuid('fulfillment_id').notNull().unique(),
    body: jsonb('body').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ name: 'receipts_request', columns: [t.requestId, t.cluster], foreignColumns: [requests.id, requests.cluster] }),
    foreignKey({ name: 'receipts_fulfillment', columns: [t.fulfillmentId, t.cluster], foreignColumns: [fulfillments.id, fulfillments.cluster] }),
  ],
)

/** A real credit that did not settle the request: paid twice, or short of the amount. */
export const duplicates = pgTable(
  'duplicates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cluster: cluster('cluster').notNull(),
    requestId: text('request_id').notNull(),
    signatureId: uuid('signature_id').notNull().unique(),
    kind: text('kind').notNull(),
    creditedBase: u64('credited_base').notNull(),
    status: text('status').notNull().default('held'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('duplicates_id_cluster').on(t.id, t.cluster),
    foreignKey({ name: 'duplicates_request', columns: [t.requestId, t.cluster], foreignColumns: [requests.id, requests.cluster] }),
    foreignKey({ name: 'duplicates_signature', columns: [t.signatureId, t.cluster], foreignColumns: [signatures.id, signatures.cluster] }),
    index('duplicates_request_status').on(t.requestId, t.status),
    check('duplicates_kind', oneOf(t.kind, ['paid-twice', 'short', 'over', 'late', 'unmatched'])),
    check('duplicates_status', oneOf(t.status, ['held', 'refunded', 'kept'])),
  ],
)

/** Money sent back, holding both the payment it answers and its own signature. */
export const refunds = pgTable(
  'refunds',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cluster: cluster('cluster').notNull(),
    requestId: text('request_id').notNull(),
    duplicateId: uuid('duplicate_id'),
    originalSignature: text('original_signature').notNull(),
    refundSignature: text('refund_signature'),
    idempotencyKey: text('idempotency_key'),
    reference: text('reference'),
    message: text('message'),
    messageHash: text('message_hash'),
    signedTransaction: text('signed_transaction'),
    lastValidBlockHeight: u64('last_valid_block_height'),
    feeLamports: u64('fee_lamports'),
    rentLamports: u64('rent_lamports'),
    privateNote: text('private_note'),
    receipt: jsonb('receipt').$type<{
      slot: string
      signature: string
      originalSignature: string
      recipient: string
      payer: string
      cluster: ClusterId
      creditedBase: string
      feeLamports: string
      blockTime: string | null
      finalizedAt: string
    }>(),
    /** Who gets the money back (the original payer). */
    recipient: text('recipient').notNull(),
    amountBase: u64('amount_base').notNull(),
    status: text('status').notNull().default('pending'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('refund_key').on(t.requestId, t.idempotencyKey),
    uniqueIndex('one_refund_per_credit').on(t.duplicateId).where(sql`${t.status} in ('pending', 'sent', 'confirmed')`),
    unique('refunds_cluster_refund_signature').on(t.cluster, t.refundSignature),
    foreignKey({ name: 'refunds_request', columns: [t.requestId, t.cluster], foreignColumns: [requests.id, requests.cluster] }),
    foreignKey({ name: 'refunds_duplicate', columns: [t.duplicateId, t.cluster], foreignColumns: [duplicates.id, duplicates.cluster] }),
    check('refunds_status', oneOf(t.status, ['pending', 'sent', 'confirmed', 'failed'])),
    check('refunds_amount_positive', sql`${t.amountBase} > 0`),
  ],
)

// ---------- Fee cover (PLAN §2.3; S04 reserves atomically) ----------

/** One covered payment: lamports reserved when Kora is asked, then spent or released. */
export const coverUses = pgTable(
  'cover_uses',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cluster: cluster('cluster').notNull(),
    wallet: text('wallet').notNull(),
    /** The UTC day the use counts against. */
    day: date('day').notNull(),
    attemptId: uuid('attempt_id').notNull().unique(),
    /** `seeker` (Genesis Token holder) or `low-sol`. */
    reason: text('reason').notNull(),
    lamportsReserved: u64('lamports_reserved').notNull(),
    lamportsSpent: u64('lamports_spent'),
    status: text('status').notNull().default('reserved'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({ name: 'cover_uses_attempt', columns: [t.attemptId, t.cluster], foreignColumns: [attempts.id, attempts.cluster] }),
    index('cover_uses_wallet_day').on(t.cluster, t.wallet, t.day),
    check('cover_uses_status', oneOf(t.status, ['reserved', 'spent', 'released'])),
    check('cover_uses_reason', oneOf(t.reason, ['seeker', 'low-sol'])),
  ],
)

/**
 * Daily cover counters, one row per wallet (`scope` = the address) and one for the cluster's
 * budget (`scope` = `cluster`). S04 increments with a conditional upsert, so two payments at once
 * can't both take the last slot.
 */
export const coverCounters = pgTable(
  'cover_counters',
  {
    cluster: cluster('cluster').notNull(),
    day: date('day').notNull(),
    scope: text('scope').notNull(),
    uses: integer('uses').notNull().default(0),
    lamports: u64('lamports').notNull().default(sql`0`),
  },
  (t) => [primaryKey({ columns: [t.cluster, t.day, t.scope] })],
)

// ---------- Shop side (PLAN F2) ----------

/** A reusable counter: printable card, NFC sticker, ticket numbers. */
export const counters = pgTable(
  'counters',
  {
    id: text('id').primaryKey(),
    cluster: cluster('cluster').notNull(),
    ownerWallet: text('owner_wallet')
      .notNull()
      .references(() => wallets.address),
    name: text('name').notNull(),
    recipient: text('recipient').notNull(),
    fiatCurrency: text('fiat_currency').notNull(),
    paused: boolean('paused').notNull().default(false),
    fixedMinor: bigint('fixed_minor',{mode:'bigint'}),
    creationKey: text('creation_key'),
    nextTicket: integer('next_ticket').notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('counters_id_cluster').on(t.id, t.cluster),
    unique('counters_creation').on(t.ownerWallet,t.cluster,t.creationKey),
    check('positive_fixed_price',sql`${t.fixedMinor} is null or ${t.fixedMinor}>0`),
    index('counters_owner').on(t.ownerWallet),
    check('counters_fiat_currency', oneOf(t.fiatCurrency, FIAT_CURRENCIES)),
  ],
)

/** A charge rung up at a counter: the request it is paid through, and its ticket number. */
export const charges = pgTable(
  'charges',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cluster: cluster('cluster').notNull(),
    counterId: text('counter_id'),
    orderName: text('order_name'),
    ticketNumber: integer('ticket_number'),
    requestId: text('request_id').notNull().unique(),
    handOver: text('hand_over').notNull().default('waiting'),
    handedOverAt: at('handed_over_at'),
    createdAt: createdAt(),
  },
  (t) => [
    check('counter_ticket_pair',sql`(${t.counterId} IS NULL AND ${t.ticketNumber} IS NULL AND ${t.orderName} IS NULL) OR (${t.counterId} IS NOT NULL AND ${t.ticketNumber} IS NOT NULL AND ${t.ticketNumber}>0)`),
    unique('charges_counter_ticket').on(t.counterId, t.ticketNumber),
    foreignKey({ name: 'charges_counter', columns: [t.counterId, t.cluster], foreignColumns: [counters.id, counters.cluster] }),
    foreignKey({ name: 'charges_request', columns: [t.requestId, t.cluster], foreignColumns: [requests.id, requests.cluster] }),
    check('charges_hand_over', oneOf(t.handOver, ['waiting', 'handed-over'])),
  ],
)

/** A card purchase through the cluster's provider (PLAN §2.4); `order:<id>` on the hub. */
export const cardOrders = pgTable(
  'card_orders',
  {
    id: text('id').primaryKey(),
    cluster: cluster('cluster').notNull(),
    wallet: text('wallet').notNull(),
    provider: text('provider').notNull(),
    side: text('side').notNull().default('buy'),
    providerOrderId: text('provider_order_id'),
    intentKey: text('intent_key'),
    deliverySignature: text('delivery_signature'),
    nextCheckAt: at('next_check_at'),
    /** Set when the card pays a request (pay by card at a counter). */
    requestId: text('request_id'),
    status: text('status').notNull(),
    fiatCurrency: text('fiat_currency'),
    fiatMinor: bigint('fiat_minor', { mode: 'bigint' }),
    assetMint: text('asset_mint'),
    assetBase: u64('asset_base'),
    detail: jsonb('detail'),
    version: integer('version').notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('card_orders_side', oneOf(t.side, ['buy', 'sell'])),
    unique('card_orders_intent').on(t.cluster, t.wallet, t.intentKey),
    unique('card_orders_delivery').on(t.cluster, t.deliverySignature),
    index('card_orders_check').on(t.nextCheckAt),
    unique('card_orders_provider_order').on(t.provider, t.providerOrderId),
    foreignKey({ name: 'card_orders_request', columns: [t.requestId, t.cluster], foreignColumns: [requests.id, requests.cluster] }),
    index('card_orders_wallet').on(t.wallet, t.createdAt),
  ],
)

// ---------- Alerts, push, baskets ----------

/**
 * A watch on a price, a pool's liquidity, top-10 holders or a loan's health. The last sample and
 * which side of the threshold it was on live here, so a restart neither misses nor repeats a
 * crossing (pre-mortem #13).
 */
export const alerts = pgTable(
  'alerts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ownerWallet: text('owner_wallet')
      .notNull()
      .references(() => wallets.address),
    /** Only a loan alert has a cluster; market alerts read Mainnet data on both. */
    cluster: cluster('cluster'),
    kind: text('kind').notNull(),
    intent:text('intent'),
    rule:jsonb('rule').$type<import('@kanjo/domain').AlertRule>(),
    series:jsonb('series').$type<import('@kanjo/domain').AlertPoint[]>().notNull().default([]),
    version:integer('version').notNull().default(1),
    lastError:text('last_error'),
    removedAt:at('removed_at'),

    /** A coin id, a mint or a loan account. */
    subject: text('subject').notNull(),
    comparator: text('comparator').notNull(),
    /** Exact decimal string. */
    threshold: text('threshold').notNull(),
    active: boolean('active').notNull().default(true),
    side: text('side').notNull().default('unknown'),
    lastSample: jsonb('last_sample').$type<import('@kanjo/domain').AlertSample>(),
    lastEvaluatedAt: at('last_evaluated_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('alerts_intent').on(t.ownerWallet,t.intent),
    index('alerts_active_kind').on(t.active, t.kind),
    index('alerts_owner').on(t.ownerWallet),
    check('alerts_kind', oneOf(t.kind, ['price', 'liquidity', 'top10', 'loan-health'])),
    check('alerts_comparator', oneOf(t.comparator, ['above', 'below'])),
    check('alerts_side', oneOf(t.side, ['above', 'below', 'unknown'])),
  ],
)

/** One row per crossing; the unique key stops a retry or a restart from firing it twice. */
export const alertEvents = pgTable(
  'alert_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    alertId: uuid('alert_id')
      .notNull()
      .references(() => alerts.id, { onDelete: 'cascade' }),
    crossingKey: text('crossing_key').notNull(),
    sample: jsonb('sample').$type<import('@kanjo/domain').Crossing>().notNull(),
    firedAt: at('fired_at').notNull().defaultNow(),
    pushedAt: at('pushed_at'),
  },
  (t) => [unique('alert_events_alert_crossing').on(t.alertId, t.crossingKey)],
)

export const pushTokens = pgTable(
  'push_tokens',
  {
    token: text('token').primaryKey(),
    wallet: text('wallet')
      .notNull()
      .references(() => wallets.address),
    platform: text('platform').notNull(),
    createdAt: createdAt(),
    lastSeenAt: at('last_seen_at').notNull().defaultNow(),
    markets:boolean('markets').notNull().default(true),
    paymentSince:at('payment_since'),
    digest:boolean('digest').notNull().default(false),
    network:cluster('network').notNull().default('mainnet'),
    utcOffset:integer('utc_offset').notNull().default(0),
  },
  (t) => [index('push_tokens_wallet').on(t.wallet), check('push_tokens_platform', oneOf(t.platform, ['android', 'ios', 'web']))],
)

/** A saved stock basket: up to five xStocks at chosen weights (PLAN F15). */
export const baskets = pgTable(
  'baskets',
  {
    id: text('id').primaryKey(),
    ownerWallet: text('owner_wallet')
      .notNull()
      .references(() => wallets.address),
    cluster: cluster('cluster').notNull().default('mainnet'),
    name: text('name').notNull(),
    items: jsonb('items').$type<{ mint: string; weightBps: number; coinId?: string }[]>().notNull(),
    shareId: text('share_id').unique(),
    intent: text('intent'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('baskets_owner').on(t.ownerWallet), unique('basket_intent').on(t.cluster, t.ownerWallet, t.intent)],
)

// ---------- Market data and budget (PLAN §2.5) ----------

/**
 * The last good answer for each market-data key, so a restart serves warm. Three times kept apart
 * (pre-mortem #8): the source's own time, our fetch time (`updated_at`), and when it goes stale.
 */
export const marketSnapshots = pgTable('market_snapshots', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  source: text('source').notNull(),
  /** Our fetch time. */
  updatedAt: at('updated_at').notNull(),
  sourceAt: at('source_at'),
  expiresAt: at('expires_at'),
})

/** Provider calls per UTC day and endpoint; socket messages count as credits, not calls. */
export const callCounts = pgTable(
  'call_counts',
  {
    day: date('day').notNull(),
    provider: text('provider').notNull(),
    endpoint: text('endpoint').notNull(),
    calls: integer('calls').notNull().default(0),
    credits: numeric('credits', { precision: 14, scale: 1, mode: 'number' }).notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.provider, t.endpoint] })],
)

/** A trade has a single-use approval and its own finalized balance proof: Jupiter on Mainnet, the test desk on Devnet. */
export const trades = pgTable('trades', {
  id: uuid('id').primaryKey(),
  cluster: cluster('cluster').notNull(),
  wallet: text('wallet').notNull(),
  intent: text('intent').notNull(),
  reference: text('reference').notNull(),
  mint: text('mint').notNull(),
  message: text('message').notNull(),
  messageHash: text('message_hash').notNull(),
  lastValidBlockHeight: bigint('last_valid_height', { mode: 'bigint' }).notNull(),
  status: text('status').$type<'quoted'|'approving'|'sent'|'confirmed'|'expired'|'failed'|'checking'>().notNull(),
  review: jsonb('review').$type<import('../chain/trade').TradeReview>().notNull(),
  signature: text('signature'),
  signedTransaction: text('signed_transaction'),
  receipt: jsonb('receipt').$type<import('../chain/trade').TradeReceipt>(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, t => [
  unique('trade_intent').on(t.cluster, t.wallet, t.intent),
  unique('trade_signature').on(t.cluster, t.signature),
  unique('trade_reference').on(t.cluster, t.reference),
  check('trade_stage', oneOf(t.status, ['quoted','approving','sent','confirmed','expired','failed','checking'])),
  check('trade_receipt', sql`(${t.status} = 'confirmed') = (${t.receipt} is not null)`),
  uniqueIndex('one_wallet_trade').on(t.cluster,t.wallet).where(sql`${t.status} in ('approving','sent','checking')`),
  index('trade_wallet_history').on(t.cluster,t.wallet,t.createdAt)
])

/** The test stocks and SOL a wallet got from the Devnet test desk when it first came, once per wallet. */
export const deskGifts = pgTable('desk_gifts', {
  wallet: text('wallet')
    .primaryKey()
    .references(() => wallets.address),
  signature: text('signature').unique(),
  items: jsonb('items')
    .$type<{ mint: string; symbol: string; image: string | null; amount: string; usd: number }[]>()
    .notNull(),
  /** The same welcome as a Kanjo payment in test USDC, when the desk had some to send. */
  requestId: text('request_id'),
  createdAt: createdAt(),
})

export const basketOrders = pgTable('basket_orders', {
  id: uuid('id').primaryKey().defaultRandom(),
  cluster: cluster('cluster').notNull(),
  wallet: text('wallet').notNull().references(()=>wallets.address),
  basketId: text('basket_id').notNull().references(()=>baskets.id),
  retryOf: uuid('retry_of'),
  intent: text('intent').notNull(),
  action: text('action').$type<'buy'|'sell'|'rebalance'>().notNull(),
  amount: text('amount').notNull(),
  status: text('status').$type<'quoted'|'approving'|'sent'|'confirmed'|'expired'|'failed'|'checking'|'partial'>().notNull(),
  groups: jsonb('groups').$type<import('../chain/basket').BatchPart[]>().notNull(),
  expiresAt: at('expires_at').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, t=>[
  unique('basket_order_intent').on(t.cluster,t.wallet,t.intent),
  check('basket_order_mainnet', sql`${t.cluster} = 'mainnet'`),
  check('basket_order_action',oneOf(t.action,['buy','sell','rebalance'])),
  check('basket_order_status',oneOf(t.status,['quoted','approving','sent','confirmed','expired','failed','checking','partial'])),
  uniqueIndex('one_wallet_basket_order').on(t.cluster,t.wallet).where(sql`${t.status} in ('approving','sent','checking')`),
  index('basket_order_history').on(t.cluster,t.wallet,t.basketId,t.createdAt),
])

export const loanOrders = pgTable('loan_orders', {
  id: uuid('id').primaryKey(),
  cluster: cluster('cluster').notNull(),
  wallet: text('wallet').notNull(),
  intent: text('intent').notNull(),
  reference: text('reference').notNull(),
  mint: text('mint').notNull(),
  vaultId: integer('vault_id').notNull(),
  positionId: integer('position_id').notNull(),
  message: text('message').notNull(),
  messageHash: text('message_hash').notNull(),
  lastValidBlockHeight: bigint('last_valid_height', { mode: 'bigint' }).notNull(),
  status: text('status').$type<'quoted'|'approving'|'sent'|'confirmed'|'expired'|'failed'|'checking'>().notNull(),
  review: jsonb('review').$type<import('../chain/loan-operate').LoanReview>().notNull(),
  signature: text('signature'),
  signedTransaction: text('signed_transaction'),
  receipt: jsonb('receipt').$type<import('../chain/loan-operate').LoanProof>(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, t => [
  unique('loan_order_intent').on(t.cluster, t.wallet, t.intent),
  unique('loan_order_signature').on(t.cluster, t.signature),
  unique('loan_order_reference').on(t.cluster, t.reference),
  check('loan_order_mainnet', sql`${t.cluster} = 'mainnet'`),
  check('loan_order_stage', oneOf(t.status, ['quoted','approving','sent','confirmed','expired','failed','checking'])),
  check('loan_order_receipt', sql`(${t.status} = 'confirmed') = (${t.receipt} is not null)`),
  uniqueIndex('one_wallet_loan_order').on(t.cluster,t.wallet).where(sql`${t.status} in ('approving','sent','checking')`),
  index('loan_order_wallet_history').on(t.cluster,t.wallet,t.createdAt)
])


export const alertDeliveries=pgTable('alert_deliveries',{
  id:uuid('id').primaryKey().defaultRandom(),
  noticeKey:text('notice_key'),
  noticeWallet:text('notice_wallet').references(()=>wallets.address,{onDelete:'cascade'}),
  noticeCluster:cluster('notice_cluster'),
  receiptId:text('receipt_id').references(()=>receipts.id,{onDelete:'cascade'}),
  eventId:uuid('event_id').references(()=>alertEvents.id,{onDelete:'cascade'}),
  device:text('device').notNull(),
  state:text('state').notNull().default('queued'),
  ticket:text('ticket'),
  attempts:integer('attempts').notNull().default(0),
  nextAt:at('next_at').notNull().defaultNow(),
  createdAt:createdAt(),
  updatedAt:updatedAt(),
},t=>[
 unique('one_wallet_notice').on(t.device,t.noticeWallet,t.noticeKey),
 check('exactly_one_notice',sql`(${t.eventId} is not null and ${t.noticeKey} is null and ${t.receiptId} is null and ${t.noticeWallet} is null and ${t.noticeCluster} is null) or (${t.eventId} is null and ${t.noticeKey} is not null and ${t.noticeWallet} is not null and ${t.noticeCluster} is not null)`),
 unique('one_notification').on(t.eventId,t.device),
 index('push_due').on(t.state,t.nextAt),
 check('delivery_state',oneOf(t.state,['queued','sending','accepted','delivered','unavailable','uncertain','failed','cancelled']))
])

// ActivityKit tokens belong to a single activity. Never reuse one for a different request.
export const livePayments = pgTable('live_payments', {
  instance: text('instance').primaryKey(),
  token: text('token').notNull().unique(),
  wallet: text('wallet').notNull(),
  cluster: cluster('cluster').notNull(),
  requestId: text('request_id').notNull(),
  createdAt: createdAt(),
  nextTry: at('next_try').defaultNow().notNull(),
  tries: integer('tries').default(0).notNull(),
}, t=>[
  foreignKey({ name: 'live_payment_request', columns:[t.requestId,t.cluster], foreignColumns:[requests.id,requests.cluster] }),
  index('live_payment_due').on(t.nextTry),
])
