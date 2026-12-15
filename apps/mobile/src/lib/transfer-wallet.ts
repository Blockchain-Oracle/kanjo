import { type SignPayment } from '@kanjo/api-client'
import { WalletProblem, type ClusterId } from '@kanjo/domain'
import { prefs, useActiveWallet } from '@/lib/prefs'
import { isSignedIn } from '@/lib/session'
import { platformWallets } from '@/wallets/platform'
import { signWithTestWallet } from '@/wallets/test-wallet'
import { useEmbeddedSolanaWallet } from '@privy-io/expo'

export function useTransferWallet(cluster: ClusterId, payer: string) {
  const device = useActiveWallet()
  const solana = useEmbeddedSolanaWallet()
  const checkWallet = () => {
    const state = prefs.get()
    if (
      !device ||
      device.cluster !== cluster ||
      state.cluster !== cluster ||
      state.active !== payer ||
      device.address !== payer ||
      !isSignedIn(payer)
    )
      throw new WalletProblem('Your wallet changed. Review the details again.')
  }

  const signTransfer: SignPayment = async (bytes) => {
    checkWallet()
    if (!device) throw new WalletProblem('Choose the paying wallet again.')
    if (device.via === 'privy') {
      const wallet = solana.status === 'connected' ? solana.wallets.find((w) => w.address === payer) : null
      if (!wallet) throw new WalletProblem('Sign in again with the account that owns this wallet.')
      const provider = await wallet.getProvider()
      checkWallet()
      return (await provider.request({ method: 'signTransaction', params: { transaction: bytes } })).signedTransaction
    }
    if (device.via === 'test') {
      const [signed] = await signWithTestWallet(payer, [bytes])
      checkWallet()
      return signed!
    }
    const result = await platformWallets.signTransaction(device, bytes)
    checkWallet()
    return result
  }
  async function signMany(transactions: Uint8Array[]) {
    checkWallet()
    if (transactions.length === 1) return [await signTransfer(transactions[0]!)]
    if (!device) throw new WalletProblem('Choose the wallet again.')
    if (device.via === 'privy') {
      const all: Uint8Array[] = []
      for (const tx of transactions) all.push(await signTransfer(tx))
      checkWallet()
      return all
    }
    if (device.via === 'test') {
      const all = await signWithTestWallet(payer, transactions)
      checkWallet()
      return all
    }
    const all = await platformWallets.signTransactions(device, transactions)
    checkWallet()
    return all
  }
  return { device, checkWallet, signTransfer, signMany }
}
