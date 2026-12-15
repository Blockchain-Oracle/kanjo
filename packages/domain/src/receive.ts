import { CLUSTERS, usdcNetwork, type ClusterId } from './clusters'
import { isBase58Address } from './scan'

export function receivingAddress(address: string | undefined, cluster: ClusterId, test = false) {
  if (!address || !isBase58Address(address) || usdcNetwork(address)) return null
  const network = 'Solana ' + CLUSTERS[cluster].label
  return {
    address,
    network,
    caption: network + ' address',
    share: 'Send on ' + network + ' only.\n' + address,
    networkNote: test ? null : 'This address works on both Solana networks. Funds stay on the network used to send them.',
    instruction: test
      ? 'A test wallet. Never send real money here.'
      : cluster === 'devnet'
        ? 'Use Devnet test SOL or test tokens only.'
        : 'Send SOL or Solana tokens on Mainnet only.',
  }
}
