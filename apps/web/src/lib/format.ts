import { CLUSTERS, type ClusterId } from '@kanjo/domain'

/** The cluster as people read it everywhere: "Solana Devnet", "Solana Mainnet" (AGENTS.md). */
export const clusterName = (cluster: ClusterId) => `Solana ${CLUSTERS[cluster].label}`
