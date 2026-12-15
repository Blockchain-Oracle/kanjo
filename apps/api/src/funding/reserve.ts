/**
 * More test money from the Devnet test desk (chain/desk.ts). Coinbase's faucet gives a whole project
 * ten claims a day, which a handful of people use up, so the desk answers first and that faucet is the
 * fallback. Its SOL is enough to try paying a small bill by swap, not only to cover a fee. The desk is
 * filled by hand from faucet.circle.com and faucet.solana.com.
 */
import { CLUSTERS } from '@kanjo/domain'
import { getTransferSolInstruction } from '@solana-program/system'
import { getCreateAssociatedTokenIdempotentInstruction, getTransferCheckedInstruction } from '@solana-program/token'
import {
  address,
  appendTransactionMessageInstructions,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
} from '@solana/kit'
import { deskSigner } from '../chain/desk'
import { TOKEN_PROGRAM } from '../chain/service'
import type { Services } from '../services'
import type { FaucetToken } from './faucet'

const USDC = 1_000_000n
const LAMPORTS = 12_000_000n
const DAY = 86_400_000
const PER_WALLET = 3
const PER_IP = 12
const mint = address(CLUSTERS.devnet.usdcMint)

/** Claims in the last day, by wallet and token, and by IP. Test money, so a restart may forget them. */
const claims = new Map<string, number[]>()
const recent = (key: string) => (claims.get(key) ?? []).filter((at) => at > Date.now() - DAY)

/** Sends one token from the desk. Null when there is no desk, it is empty, or this person has had their share. */
export async function sendFromDesk(s: Services, wallet: string, token: FaucetToken, ip: string) {
  const desk = await deskSigner(s)
  if (!desk) return null
  const keys = [wallet + ':' + token, 'ip:' + ip + ':' + token]
  if (recent(keys[0]!).length >= PER_WALLET || recent(keys[1]!).length >= PER_IP) return null
  // Counted before sending, so two taps at once can't both pass, and given back if nothing went out.
  const at = Date.now()
  for (const key of keys) claims.set(key, [...recent(key), at])
  try {
    const rpc = s.chain.rpc('devnet')
    const to = address(wallet)
    const [source, target, block] = await Promise.all([
      s.chain.associatedTokenAccount(desk.address, mint, TOKEN_PROGRAM),
      s.chain.associatedTokenAccount(wallet, mint, TOKEN_PROGRAM),
      rpc.getLatestBlockhash({ commitment: 'confirmed' }).send(),
    ])
    const steps =
      token === 'sol'
        ? [
            getTransferSolInstruction({
              source: desk,
              destination: to,
              amount: LAMPORTS,
            }),
          ]
        : [
            getCreateAssociatedTokenIdempotentInstruction({
              payer: desk,
              owner: to,
              ata: address(target),
              mint,
            }),
            getTransferCheckedInstruction({
              source: address(source),
              mint,
              destination: address(target),
              authority: desk,
              amount: USDC,
              decimals: 6,
            }),
          ]
    const signed = await signTransactionMessageWithSigners(
      pipe(
        createTransactionMessage({ version: 0 }),
        (m) => setTransactionMessageFeePayerSigner(desk, m),
        (m) => setTransactionMessageLifetimeUsingBlockhash(block.value, m),
        (m) => appendTransactionMessageInstructions(steps, m),
      ),
    )
    // Preflight refuses an empty desk here, before anything is sent.
    const signature = await rpc
      .sendTransaction(getBase64EncodedWireTransaction(signed), {
        encoding: 'base64',
        preflightCommitment: 'confirmed',
      })
      .send()
    return { signature: String(signature) }
  } catch {
    for (const key of keys)
      claims.set(
        key,
        recent(key).filter((one) => one !== at),
      )
    console.error('Test desk could not send ' + token)
    return null
  }
}
