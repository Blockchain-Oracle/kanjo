import { type SignPayment } from '@kanjo/api-client'
import { WalletProblem, type ClusterId } from '@kanjo/domain'
import { prefs, useActiveWallet } from '@/lib/prefs'
import { isSignedIn } from '@/lib/session'
import { findWallet, standardWallet, signStandardBatch } from '@/wallets/standard'

export function useTransferWallet(cluster: ClusterId, payer: string) {
  const device = useActiveWallet()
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
    const wallet = device?.name ? findWallet(device.name) : null
    const account = wallet?.accounts.find((a) => a.address === payer)
    if (!wallet || !account) throw new WalletProblem('Reconnect the paying wallet in this browser.')
    const signed = await standardWallet(wallet, account, cluster).signTransaction(bytes)
    checkWallet()
    return signed
  }
  async function signMany(transactions: Uint8Array[]) {
    checkWallet()
    if (transactions.length === 1) return [await signTransfer(transactions[0]!)]
    const wallet = device?.name ? findWallet(device.name) : null
    const account = wallet?.accounts.find((a) => a.address === payer)
    if (!wallet || !account) throw new WalletProblem('Reconnect this wallet in your browser.')
    const all = await signStandardBatch(wallet, account, cluster, transactions)
    checkWallet()
    return all
  }
  return { device, checkWallet, signTransfer, signMany }
}
