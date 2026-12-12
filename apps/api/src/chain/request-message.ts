import { CLUSTERS, type ClusterId } from '@kanjo/domain'
import { getCreateAssociatedTokenIdempotentInstruction, getTransferCheckedInstruction } from '@solana-program/token'
import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  assertIsTransactionWithinSizeLimit,
  compileTransaction,
  createNoopSigner,
  createTransactionMessage,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type TransactionMessageBytesBase64,
} from '@solana/kit'
import type { requests } from '../db/schema'
import { ApiError, badRequest } from '../lib/errors'
import type { Services } from '../services'
import { TOKEN_PROGRAM } from './service'

type Request = Pick<typeof requests.$inferSelect, 'cluster' | 'recipient' | 'status' | 'expiresAt' | 'usdcBase' | 'reference'>

/** Compile the transfer for an RPC price check. A review has no signature and cannot be sent.
 * Build a new message with the latest blockhash and recheck all costs at approval time. */
export async function buildRequestMessage(s: Services, bill: Request, payerAddress: string, cluster: ClusterId, sponsor?: string) {
  if (bill.cluster !== cluster) throw new ApiError(409, 'wrong-cluster', 'Switch to the network shown on this request first.')
  if (bill.status !== 'open' || bill.expiresAt.getTime() <= Date.now())
    throw new ApiError(409, 'request-closed', 'This request is no longer open.')
  if (payerAddress === bill.recipient) throw badRequest('Choose a different wallet to pay this request.')
  const rpc = s.chain.rpc(cluster)
  const payer = createNoopSigner(address(payerAddress))
  const feePayer = sponsor ? createNoopSigner(address(sponsor)) : payer
  const recipient = address(bill.recipient)
  const mint = address(CLUSTERS[cluster].usdcMint)
  const [source, destination, block] = await Promise.all([
    s.chain.associatedTokenAccount(payerAddress, mint, TOKEN_PROGRAM),
    s.chain.associatedTokenAccount(recipient, mint, TOKEN_PROGRAM),
    rpc.getLatestBlockhash({ commitment: 'confirmed' }).send(),
  ])
  const target = address(destination)
  const transfer = getTransferCheckedInstruction({
    source: address(source),
    mint,
    destination: target,
    authority: payer,
    amount: bill.usdcBase,
    decimals: 6,
  })
  // Classic SPL Token ignores this extra account for a single-owner transfer. The message still requires its signature.
  const referenced = {
    ...transfer,
    accounts: [...transfer.accounts, { address: address(bill.reference), role: AccountRole.READONLY_SIGNER }],
  }
  const create = getCreateAssociatedTokenIdempotentInstruction({ payer: feePayer, ata: target, owner: recipient, mint })
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(feePayer.address, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(block.value, m),
    (m) => appendTransactionMessageInstructions([create, referenced], m),
  )
  const transaction = compileTransaction(message)
  assertIsTransactionWithinSizeLimit(transaction)
  const encoded = Buffer.from(transaction.messageBytes).toString('base64') as TransactionMessageBytesBase64
  const [fee, account, minimum] = await Promise.all([
    rpc.getFeeForMessage(encoded, { commitment: 'confirmed' }).send(),
    rpc.getAccountInfo(target, { commitment: 'confirmed', encoding: 'jsonParsed' }).send(),
    rpc.getMinimumBalanceForRentExemption(165n, { commitment: 'confirmed' }).send(),
  ])
  if (fee.value == null) throw new ApiError(503, 'no-fee', 'The fee quote expired. Refresh to check the cost again.')
  if (account.value) {
    const data = account.value.data as { parsed?: { info?: { owner?: string; mint?: string; state?: string } } }
    const info = data.parsed?.info
    if (account.value.owner !== TOKEN_PROGRAM || info?.owner !== recipient || info.mint !== mint || info.state !== 'initialized') {
      throw new ApiError(409, 'destination-unavailable', 'The recipient’s USDC account cannot receive this payment.')
    }
  }
  const rent = account.value ? 0n : minimum
  return {
    transaction,
    block: block.value,
    source,
    target,
    maximumLamports: fee.value + minimum,
    costs: {
      cluster,
      feeLamports: String(fee.value),
      rentLamports: String(rent),
      totalLamports: String(fee.value + rent),
      checkedAt: new Date().toISOString(),
    },
  }
}
