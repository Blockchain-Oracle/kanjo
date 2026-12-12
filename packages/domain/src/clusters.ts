/**
 * Public settings for each Solana cluster Kanjo runs on.
 *
 * Shared by the apps and the API. Nothing secret belongs here: keyed RPC URLs
 * and fee-payer endpoints live only in the API's environment (apps/api/src/config.ts).
 */

export const CLUSTER_IDS = ['mainnet', 'devnet'] as const
export type ClusterId = (typeof CLUSTER_IDS)[number]

/** Wallet Standard chain names, as Mobile Wallet Adapter and Wallet Standard use them. */
export type ChainId = `solana:${ClusterId}`

export type SwapRoute = 'jupiter' | 'raydium-devnet'
export type CardProvider = 'coinbase-onramp' | 'moonpay-test'

export interface ClusterInfo {
  id: ClusterId
  chain: ChainId
  /** Shown to people exactly like this; never paraphrased (AGENTS.md). */
  label: 'Mainnet' | 'Devnet'
  /** Native USDC mint on this cluster (Circle). */
  usdcMint: string
  usdcDecimals: 6
  swapRoute: SwapRoute
  cardProvider: CardProvider
  /** Explorer transaction link for a signature. */
  explorerTx: (signature: string) => string
}

export const CLUSTERS: Record<ClusterId, ClusterInfo> = {
  mainnet: {
    id: 'mainnet',
    chain: 'solana:mainnet',
    label: 'Mainnet',
    usdcMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    usdcDecimals: 6,
    swapRoute: 'jupiter',
    cardProvider: 'coinbase-onramp',
    explorerTx: (signature) => `https://explorer.solana.com/tx/${signature}`,
  },
  devnet: {
    id: 'devnet',
    chain: 'solana:devnet',
    label: 'Devnet',
    usdcMint: '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU',
    usdcDecimals: 6,
    swapRoute: 'raydium-devnet',
    cardProvider: 'moonpay-test',
    explorerTx: (signature) => `https://explorer.solana.com/tx/${signature}?cluster=devnet`,
  },
}

export function isClusterId(value: unknown): value is ClusterId {
  return typeof value === 'string' && (CLUSTER_IDS as readonly string[]).includes(value)
}

/** A mint on one cluster may be an ordinary system account on another. */
export function usdcNetwork(address: string | null | undefined): ClusterId | undefined {
  return CLUSTER_IDS.find((id) => CLUSTERS[id].usdcMint === address)
}
