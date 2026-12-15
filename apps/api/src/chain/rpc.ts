/**
 * One kit RPC per cluster on a failover transport (PLAN §2.1, S01 check 9, pre-mortem #11):
 * Helius first, the public RPC when Helius fails over HTTP or the network. The same JSON-RPC payload
 * goes to both, so the cluster and commitment never change. A JSON-RPC error in a good response is
 * not a failover: it is the chain's answer. Every call is counted per provider and method, and a
 * keyed URL never reaches a log or an error message.
 */
import type { ClusterId } from '@kanjo/domain'
import {
  isSolanaError,
  SOLANA_ERROR__JSON_RPC__SERVER_ERROR_MIN_CONTEXT_SLOT_NOT_REACHED,
  createDefaultRpcTransport,
  createSolanaRpcFromTransport,
  type RpcTransport,
} from '@solana/kit'

import { ProviderError } from '../lib/errors'
import type { Provider, Usage } from '../lib/usage'

const PUBLIC_RPC: Record<ClusterId, string> = {
  mainnet: 'https://api.mainnet-beta.solana.com',
  devnet: 'https://api.devnet.solana.com',
}
const HELIUS_RPC: Record<ClusterId, string> = {
  mainnet: 'https://mainnet.helius-rpc.com/?api-key=',
  devnet: 'https://devnet.helius-rpc.com/?api-key=',
}
const TIMEOUT_MS = 10_000

export function createRpc(cluster: ClusterId, heliusKey: string | undefined, usage: Usage, only?: string) {
  return createSolanaRpcFromTransport(failoverTransport(cluster, heliusKey, usage, only))
}

export type SolanaRpc = ReturnType<typeof createRpc>

function failoverTransport(cluster: ClusterId, heliusKey: string | undefined, usage: Usage, only?: string): RpcTransport {
  const providers: { name: Provider; transport: RpcTransport }[] = []
  if (heliusKey && !only) providers.push({ name: 'helius', transport: createDefaultRpcTransport({ url: `${HELIUS_RPC[cluster]}${heliusKey}` }) })
  providers.push({ name: 'solana-public-rpc', transport: createDefaultRpcTransport({ url: only ?? PUBLIC_RPC[cluster] }) })

  const transport = async <TResponse>(config: Parameters<RpcTransport>[0]) => {
    const method = (config.payload as { method?: unknown } | null)?.method
    const label = `${cluster}:${typeof method === 'string' ? method : 'batch'}`
    const failures: string[] = []
    for (const provider of providers) {
      usage.count(provider.name, label)
      const timeout = AbortSignal.timeout(TIMEOUT_MS)
      const signal = config.signal ? AbortSignal.any([config.signal, timeout]) : timeout
      try {
        return await provider.transport<TResponse>({ ...config, signal })
      } catch (error) {
        if (config.signal?.aborted) throw error
        failures.push(`${provider.name}: ${describe(error)}`)
      }
    }
    console.warn(`rpc ${label} failed on every provider (${failures.join('; ')})`)
    throw new ProviderError('solana-rpc', null, `Solana ${cluster} RPC is unavailable`)
  }
  return transport as RpcTransport
}

/** An error's kind and HTTP status, never its message (a kit HTTP error can quote the request). */
function describe(error: unknown): string {
  const context = (error as { context?: { statusCode?: number } }).context
  if (context?.statusCode) return `HTTP ${context.statusCode}`
  if (error instanceof Error && error.name === 'TimeoutError') return 'timeout'
  return error instanceof Error ? error.name : 'error'
}

// A load-balanced read can reach a node behind the account snapshot. Retain
// the minimum slot and the identical bytes on every simulation retry.
export async function simulateAtSnapshot<T>(simulate: () => Promise<T>): Promise<T> {
  for (let retry = 0; ; retry++) {
    try {
      return await simulate()
    } catch (e) {
      if (retry >= 3 || !isSolanaError(e, SOLANA_ERROR__JSON_RPC__SERVER_ERROR_MIN_CONTEXT_SLOT_NOT_REACHED)) throw e
      await new Promise((resolve) => setTimeout(resolve, 350 * (retry + 1)))
    }
  }
}
