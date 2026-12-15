/**
 * What the chain says, per cluster, through our RPC (clients never call a keyed RPC). Ported from the
 * board's providers (`preview/app/providers.mjs`) with the S01 rules:
 * - a mint's raw config is cached and its multiplier applied at read time, never a cached derived
 *   multiplier; a config that can't be read is unknown, never 1 (pre-mortem #9);
 * - an RPC failure is an error (502), never an empty wallet (pre-mortem #11);
 * - the send check reads the destination's own associated token account (pre-mortem #12).
 */
import { CACHE_TTL_MS, CLUSTERS, usdcNetwork, type ClusterId, type Fresh } from '@kanjo/domain'
import { effectiveMultiplier, multiplierChangesAt, type ScaledUiAmountConfig } from '@kanjo/solana'
import { getSeekerGenesisTokens } from '@solana-mobile/skr-genesis-token'
import { address, isOffCurveAddress, getAddressEncoder, getProgramDerivedAddress, type Address } from '@solana/kit'

import { cacheKey } from '../lib/keys'
import type { SnapshotCache } from '../market/cache'
import type { SolanaRpc } from './rpc'

export const SOL_MINT = 'So11111111111111111111111111111111111111112'
export const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
export const TOKEN_2022_PROGRAM = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
export const ATA_PROGRAM = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'
const SYSTEM_PROGRAM = '11111111111111111111111111111111'
/** A classic token account's size; its rent is what opening a recipient's USDC account costs. */
const TOKEN_ACCOUNT_BYTES = 165n
/** Solana's base fee per signature (https://solana.com/docs/core/fees). Priority fees come on top. */
const BASE_FEE_LAMPORTS = '5000'
const COMMITMENT = 'confirmed'
const SOURCE = 'solana-rpc'

/** A mint's raw config as cached: everything needed to apply the multiplier at read time. */
export interface MintConfig {
  mint: string
  exists: boolean
  isMint: boolean
  program: 'token' | 'token-2022' | null
  owner: string | null
  decimals: number | null
  mintAuthority: string | null
  freezeAuthority: string | null
  extensions: string[]
  scaled: ScaledUiAmountConfig | null
  /** Token-2022 metadata symbol (the issuer's spelling, NVDAx), when the mint carries it. */
  symbol: string | null
  name: string | null
  controls: string[]
}

/**
 * The multiplier from raw units to the amount wallets show, now. Null when it can't be one number:
 * the config is unknown, or the mint is interest-bearing (interest accrues every second, so the
 * chain's own `uiAmountString` at a slot is the exact figure).
 */
export function uiMultiplier(config: MintConfig | undefined, now = Date.now()): string | null {
  if (!config) return null
  if (config.extensions.includes(INTEREST_BEARING)) return null
  return effectiveMultiplier(config.scaled, now)
}

export const INTEREST_BEARING = 'interestBearingConfig'

export interface RawHoldings {
  owner: string
  cluster: ClusterId
  slot: string
  lamports: string
  tokens: {
    account: string
    mint: string
    program: 'token' | 'token-2022'
    raw: string
    decimals: number
    /** RPC's own `uiAmountString`: the multiplier as the chain applied it at this slot. */
    rpcShown: string | null
  }[]
}

type Parsed = { parsed?: { type?: string; info?: Record<string, unknown> } }
type Extension = { extension: string; state?: Record<string, unknown> }

export class Chain {
  private addressEncoder = getAddressEncoder()

  constructor(
    private readonly rpcs: Record<ClusterId, SolanaRpc>,
    private readonly cache: SnapshotCache,
  ) {}

  rpc(cluster: ClusterId) {
    return this.rpcs[cluster]
  }

  /** After Kanjo itself has moved something in a wallet: the next read of its balances is a new one. */
  recheck(cluster: ClusterId, owner: string) {
    this.cache.drop(cacheKey('holdings', cluster, COMMITMENT, owner))
  }

  /** SOL and every non-empty token account from both programs, amounts exact. */
  holdings(cluster: ClusterId, owner: string): Promise<Fresh<RawHoldings>> {
    return this.cache.get(cacheKey('holdings', cluster, COMMITMENT, owner), {
      ttlMs: CACHE_TTL_MS.holdings,
      source: SOURCE,
      persist: false,
      stretch: false,
      load: async () => {
        const rpc = this.rpcs[cluster]
        const who = address(owner)
        const [balance, classic, t22] = await Promise.all([
          rpc.getBalance(who, { commitment: COMMITMENT }).send(),
          rpc.getTokenAccountsByOwner(who, { programId: address(TOKEN_PROGRAM) }, { encoding: 'jsonParsed', commitment: COMMITMENT }).send(),
          rpc.getTokenAccountsByOwner(who, { programId: address(TOKEN_2022_PROGRAM) }, { encoding: 'jsonParsed', commitment: COMMITMENT }).send(),
        ])
        const tokens: RawHoldings['tokens'] = []
        for (const [program, answer] of [['token', classic], ['token-2022', t22]] as const) {
          for (const { pubkey, account } of answer.value) {
            const info = (account.data as Parsed).parsed?.info as
              | { mint: string; tokenAmount: { amount: string; decimals: number; uiAmountString?: string } }
              | undefined
            if (!info || info.tokenAmount.amount === '0') continue
            tokens.push({
              account: String(pubkey),
              mint: info.mint,
              program,
              raw: info.tokenAmount.amount,
              decimals: Number(info.tokenAmount.decimals),
              rpcShown: info.tokenAmount.uiAmountString ?? null,
            })
          }
        }
        const slot = [balance.context.slot, classic.context.slot, t22.context.slot].reduce((a, b) => (a > b ? a : b))
        return { value: { owner, cluster, slot: String(slot), lamports: String(balance.value), tokens } }
      },
    })
  }

  /**
   * Raw configs for many mints: each cached under its own key, the missing ones read in batches of
   * 100 with one `getMultipleAccounts`. A mint whose read failed is left out of the map (unknown).
   */
  async mintConfigs(cluster: ClusterId, mints: readonly string[]): Promise<Map<string, MintConfig>> {
    const found = new Map<string, MintConfig>()
    const missing: string[] = []
    for (const mint of new Set(mints)) {
      const cached = this.cache.peek<MintConfig>(cacheKey('mint-config', cluster, mint))
      if (cached && !cached.stale) found.set(mint, cached.value)
      else missing.push(mint)
    }
    missing.sort()
    for (let start = 0; start < missing.length; start += 100) {
      const chunk = missing.slice(start, start + 100)
      try {
        const answer = await this.rpcs[cluster]
          .getMultipleAccounts(chunk.map((mint) => address(mint)), { encoding: 'jsonParsed', commitment: COMMITMENT })
          .send()
        chunk.forEach((mint, index) => {
          const config = toMintConfig(mint, answer.value[index] ?? null)
          this.cache.put(cacheKey('mint-config', cluster, mint), { value: config }, { ttlMs: CACHE_TTL_MS.mintConfig, source: SOURCE })
          found.set(mint, config)
        })
      } catch {
        // Unknown, never assumed: callers show these mints without a multiplier-derived amount or price.
        for (const mint of chunk) {
          const old = this.cache.peek<MintConfig>(cacheKey('mint-config', cluster, mint))
          if (old) found.set(mint, old.value)
        }
      }
    }
    return found
  }

  /** The facts a payer needs about one mint (decimals, multiplier now, issuer controls). */
  async mintFacts(cluster: ClusterId, mint: string, now = Date.now()) {
    if (mint === SOL_MINT) {
      return { mint, cluster, program: 'native' as const, decimals: 9, multiplier: '1', multiplierChangesAt: null, interestBearing: false, controls: [], symbol: 'SOL', name: 'Solana' }
    }
    const config = (await this.mintConfigs(cluster, [mint])).get(mint)
    if (!config) return null
    if (!config.isMint) return { mint, cluster, notAMint: true as const }
    return {
      mint,
      cluster,
      program: config.program,
      decimals: config.decimals,
      multiplier: uiMultiplier(config, now),
      multiplierChangesAt: uiMultiplier(config, now) ? multiplierChangesAt(config.scaled, now) : null,
      interestBearing: config.extensions.includes(INTEREST_BEARING),
      controls: config.controls,
      symbol: config.symbol,
      name: config.name,
    }
  }

  /** What an address is on a cluster: a wallet, a mint, a token account, a program, or nothing yet. */
  account(cluster: ClusterId, target: string) {
    return this.cache.get<AccountInfo>(cacheKey('account', cluster, COMMITMENT, target), {
      ttlMs: CACHE_TTL_MS.account,
      source: SOURCE,
      persist: false,
      stretch: false,
      load: async () => {
        const { value } = await this.rpcs[cluster].getAccountInfo(address(target), { encoding: 'jsonParsed', commitment: COMMITMENT }).send()
        if (!value) return { value: { address: target, cluster, exists: false, kind: 'wallet', program: null, lamports: '0' } }
        const owner = String(value.owner)
        const type = (value.data as Parsed).parsed?.type
        const tokenOwned = owner === TOKEN_PROGRAM || owner === TOKEN_2022_PROGRAM
        const kind: AccountKind = value.executable
          ? 'program'
          : tokenOwned && type === 'mint'
            ? 'mint'
            : tokenOwned && type === 'account'
              ? 'token-account'
              : owner === SYSTEM_PROGRAM
                ? 'wallet'
                : 'other'
        return { value: { address: target, cluster, exists: true, kind, program: owner, lamports: String(value.lamports) } }
      },
    })
  }

  /**
   * Before sending USDC: the destination's own associated token account for the cluster's USDC
   * (not "any USDC account the owner has"), the rent to open it if missing, and the base fee,
   * labelled an estimate (S06 prices the compiled message).
   */
  sendCheck(cluster: ClusterId, to: string) {
    return this.cache.get(cacheKey('send-check', cluster, COMMITMENT, to), {
      ttlMs: CACHE_TTL_MS.account,
      source: SOURCE,
      persist: false,
      stretch: false,
      load: async () => {
        const mint = CLUSTERS[cluster].usdcMint
        const tokenAccount = await this.associatedTokenAccount(to, mint, TOKEN_PROGRAM)
        const rpc = this.rpcs[cluster]
        const [destination, ata, rent] = await Promise.all([
          this.account(cluster, to),
          rpc.getAccountInfo(address(tokenAccount), { encoding: 'base64', commitment: COMMITMENT }).send(),
          this.rentForTokenAccount(cluster),
        ])
        return {
          value: {
            to,
            cluster,
            mint,
            destinationKind: destination.value.kind,
            destinationIsWallet: destination.value.kind === 'wallet' && !usdcNetwork(to) && to !== SYSTEM_PROGRAM && !isOffCurveAddress(address(to)),
            exists: destination.value.exists,
            tokenAccount,
            hasTokenAccount: ata.value != null,
            rentLamports: ata.value != null ? '0' : rent,
            baseFeeLamports: BASE_FEE_LAMPORTS,
            feesAreEstimate: true,
          },
        }
      },
    })
  }

  /** Which program and extensions each mint uses (Mainnet board's "mints" panel), up to 10. */
  async mints(cluster: ClusterId, mints: readonly string[]) {
    const configs = await this.mintConfigs(cluster, mints)
    return mints.map((mint) => {
      const config = configs.get(mint)
      if (!config) return { mint, known: false as const }
      return {
        mint,
        known: true as const,
        exists: config.exists,
        isMint: config.isMint,
        program: config.program,
        mintAuthority: config.mintAuthority,
        freezeAuthority: config.freezeAuthority,
        decimals: config.decimals,
        extensions: config.extensions,
      }
    })
  }

  /** Seeker Genesis Token holdings, read with Solana Mobile's own package (Mainnet only). */
  seeker(owner: string) {
    return this.cache.get(cacheKey('seeker', 'mainnet', owner), {
      ttlMs: CACHE_TTL_MS.seeker,
      source: SOURCE,
      persist: false,
      stretch: false,
      load: async () => {
        const tokens = await getSeekerGenesisTokens(this.rpcs.mainnet, address(owner))
        return {
          value: {
            owner,
            cluster: 'mainnet' as const,
            holds: tokens.length > 0,
            tokens: tokens.map((token) => ({ mint: String(token.mint), memberNumber: token.memberNumber.toString() })),
          },
        }
      },
    })
  }

  async associatedTokenAccount(owner: string, mint: string, tokenProgram: string): Promise<string> {
    const [pda] = await getProgramDerivedAddress({
      programAddress: address(ATA_PROGRAM),
      seeds: [this.addressEncoder.encode(address(owner)), this.addressEncoder.encode(address(tokenProgram)), this.addressEncoder.encode(address(mint))],
    })
    return String(pda)
  }

  async rentForTokenAccount(cluster: ClusterId, bytes = TOKEN_ACCOUNT_BYTES): Promise<string> {
    const answer = await this.cache.get(cacheKey('rent', cluster, String(bytes)), {
      ttlMs: 60 * 60_000,
      source: SOURCE,
      persist: false,
      stretch: false,
      load: async () => ({ value: String(await this.rpcs[cluster].getMinimumBalanceForRentExemption(bytes).send()) }),
    })
    return answer.value
  }
}

export type AccountKind = 'wallet' | 'mint' | 'token-account' | 'program' | 'other'

export interface AccountInfo {
  address: string
  cluster: ClusterId
  exists: boolean
  kind: AccountKind
  /** The owning program; null when the account doesn't exist yet. */
  program: string | null
  lamports: string
}

function toMintConfig(mint: string, account: { owner: Address; data: unknown } | null): MintConfig {
  if (!account) {
    return { mint, exists: false, isMint: false, program: null, owner: null, decimals: null, mintAuthority: null, freezeAuthority: null, extensions: [], scaled: null, symbol: null, name: null, controls: [] }
  }
  const owner = String(account.owner)
  const parsed = (account.data as Parsed).parsed
  const info = (parsed?.info ?? {}) as {
    decimals?: number
    mintAuthority?: string | null
    freezeAuthority?: string | null
    extensions?: Extension[]
  }
  const extensions = info.extensions ?? []
  const state = (name: string) => extensions.find((entry) => entry.extension === name)?.state
  const scaled = state('scaledUiAmountConfig') as
    | { multiplier: string | number; newMultiplier: string | number; newMultiplierEffectiveTimestamp: bigint | number | string }
    | undefined
  const metadata = state('tokenMetadata') as { symbol?: string; name?: string } | undefined
  const pausable = state('pausableConfig') as { paused?: boolean } | undefined
  return {
    mint,
    exists: true,
    isMint: parsed?.type === 'mint',
    program: owner === TOKEN_2022_PROGRAM ? 'token-2022' : owner === TOKEN_PROGRAM ? 'token' : null,
    owner,
    decimals: info.decimals != null ? Number(info.decimals) : null,
    mintAuthority: info.mintAuthority ?? null,
    freezeAuthority: info.freezeAuthority ?? null,
    extensions: extensions.map((entry) => entry.extension),
    // Kept as exact strings (kit gives the timestamp as a bigint, which JSON can't hold).
    scaled: scaled
      ? { multiplier: String(scaled.multiplier), newMultiplier: String(scaled.newMultiplier), newMultiplierEffectiveTimestamp: String(scaled.newMultiplierEffectiveTimestamp) }
      : null,
    symbol: metadata?.symbol?.trim() || null,
    name: metadata?.name?.trim() || null,
    controls: [
      info.freezeAuthority ? 'freeze' : null,
      (state('permanentDelegate') as { delegate?: string } | undefined)?.delegate ? 'permanentDelegate' : null,
      pausable ? (pausable.paused ? 'paused' : 'pausable') : null,
      (state('transferHook') as { programId?: string } | undefined)?.programId ? 'transferHook' : null,
    ].filter((entry): entry is string => entry != null),
  }
}
