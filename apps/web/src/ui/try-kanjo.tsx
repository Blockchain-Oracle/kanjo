/**
 * Test money only: what a person can do here on their own, under their holdings. Kanjo's test café sends a bill,
 * the test desk swaps, and the test payer pays, so nobody needs a second wallet to see the whole app.
 */
import { apiProblem, testBill, sayProblem, useSwapsHere, welcomeWallet } from '@kanjo/api-client'
import { CLUSTERS, NVDAX_MINT, SOL_MINT, TSLAX_MINT, type HoldingLine } from '@kanjo/domain'
import { useMutation } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'

import { api, queries, queryClient } from '@/lib/api'
import { putAway, usePrefs } from '@/lib/prefs'
import { isSignedIn, useSession } from '@/lib/session'
import { Row, SectionHead } from '@/ui/parts'

/** `lines`: what the wallet holds, largest first; the first one the desk swaps is the one it suggests swapping. */
export function TryKanjo({ address, lines, test }: { address: string; lines: HoldingLine[]; test: boolean }) {
  const navigate = useNavigate()
  const prefs = usePrefs()
  const signed = isSignedIn(address, useSession())
  const desk = useSwapsHere(queries.desk(), 'devnet')
  const connect = () => void navigate({ to: '/connect', search: { then: '/' } })
  // A session that ended opens the wallet drawer, where one tap signs in again.
  const onError = (error: unknown) => {
    if (apiProblem(error).status === 401) connect()
  }
  const say = (error: unknown) => sayProblem(error, 'That didn’t go through. Try again.')
  const bill = useMutation({
    onError,
    mutationFn: () => testBill(api, prefs.currency),
    onSuccess: (id) => navigate({ to: '/r/$id', params: { id } }),
  })
  const from = lines.find((line) => ![SOL_MINT, CLUSTERS.mainnet.usdcMint].includes(line.mint) && desk.has(line.mint))
  const nvidia = from?.mint !== NVDAX_MINT
  const starter = useMutation({ onError, mutationFn: () => welcomeWallet(api, queryClient, address) })
  if (desk.checking || !desk.open || prefs.putAway.includes('try')) return null
  return (
    <section>
      <SectionHead
        title="Try Kanjo"
        action={
          <button type="button" className="text-button" onClick={() => putAway('try')}>
            Hide
          </button>
        }
      />
      <div className="list">
        <Row
          glyph="receipt"
          title="Pay a test bill"
          sub={
            bill.isPending ? 'Getting the bill…' : bill.error ? say(bill.error) : 'A flat white from Kanjo’s test café'
          }
          busy={bill.isPending}
          onClick={() => (signed ? bill.mutate() : connect())}
        />
        {from ? (
          <Row
            glyph="arrows-left-right"
            title={`Swap ${from.name} for ${nvidia ? 'NVIDIA' : 'Tesla'}`}
            sub="At today’s price, with no fee"
            link={{ to: '/trade', search: { mint: nvidia ? NVDAX_MINT : TSLAX_MINT, counter: from.mint, side: 'buy' } }}
          />
        ) : test || starter.isSuccess ? null : (
          <Row
            glyph="chart-line-up"
            title="Get test stocks"
            sub={
              starter.isPending
                ? 'Adding them to your wallet…'
                : starter.error
                  ? say(starter.error)
                  : 'NVIDIA, Tesla and S&P 500, free to swap'
            }
            busy={starter.isPending}
            onClick={() => (signed ? starter.mutate() : connect())}
          />
        )}
        <Row
          glyph="hand-coins"
          title="Ask for money"
          sub="Our test payer can pay your bill"
          link={{ to: '/request' }}
        />
        <Row glyph="users-three" title="Split a bill" sub="One link for each person" link={{ to: '/split' }} />
      </div>
    </section>
  )
}
