/**
 * Test money only: what a person can do here on their own, under their holdings. Kanjo's test café sends a bill,
 * the test desk swaps, and the test payer pays, so nobody needs a second wallet to see the whole app.
 */
import { apiProblem, testBill, sayProblem, useSwapsHere, welcomeWallet } from '@kanjo/api-client'
import { CLUSTERS, NVDAX_MINT, SOL_MINT, TSLAX_MINT, type HoldingLine } from '@kanjo/domain'
import { useMutation } from '@tanstack/react-query'
import { View } from 'react-native'

import { api, queries, queryClient } from '@/lib/api'
import { putAway, usePrefs } from '@/lib/prefs'
import { isSignedIn, useSession } from '@/lib/session'
import { Row, Spread, TextButton, go } from '@/ui/parts'
import { T } from '@/ui/text'

/** `lines`: what the wallet holds, largest first; the first one the desk swaps is the one it suggests swapping. */
export function TryKanjo({ address, lines, test }: { address: string; lines: HoldingLine[]; test: boolean }) {
  const prefs = usePrefs()
  const signed = isSignedIn(address, useSession())
  const desk = useSwapsHere(queries.desk(), 'devnet')
  const connect = () => go({ pathname: '/connect', params: { then: '/' } })
  // A session that ended opens the wallet drawer, where one tap signs in again.
  const onError = (error: unknown) => {
    if (apiProblem(error).status === 401) connect()
  }
  const say = (error: unknown) => sayProblem(error, 'That didn’t go through. Try again.')
  const bill = useMutation({
    onError,
    mutationFn: () => testBill(api, prefs.currency),
    onSuccess: (id) => go({ pathname: '/r/[id]', params: { id } }),
  })
  const from = lines.find((line) => ![SOL_MINT, CLUSTERS.mainnet.usdcMint].includes(line.mint) && desk.has(line.mint))
  const nvidia = from?.mint !== NVDAX_MINT
  const starter = useMutation({ onError, mutationFn: () => welcomeWallet(api, queryClient, address) })
  if (desk.checking || !desk.open || prefs.putAway.includes('try')) return null
  return (
    <View style={{ gap: 4 }}>
      <Spread>
        <T role="title" accessibilityRole="header">
          Try Kanjo
        </T>
        <TextButton onPress={() => putAway('try')}>Hide</TextButton>
      </Spread>
      <View>
        <Row
          glyph="receipt"
          title="Pay a test bill"
          sub={
            bill.isPending ? 'Getting the bill…' : bill.error ? say(bill.error) : 'A flat white from Kanjo’s test café'
          }
          busy={bill.isPending}
          onPress={() => (signed ? bill.mutate() : connect())}
        />
        {from ? (
          <Row
            glyph="arrows-left-right"
            title={`Swap ${from.name} for ${nvidia ? 'NVIDIA' : 'Tesla'}`}
            sub="At today’s price, with no fee"
            href={{
              pathname: '/trade',
              params: { mint: nvidia ? NVDAX_MINT : TSLAX_MINT, counter: from.mint, side: 'buy' },
            }}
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
            onPress={() => (signed ? starter.mutate() : connect())}
          />
        )}
        <Row
          glyph="hand-coins"
          title="Ask for money"
          sub="Our test payer can pay your bill"
          href="/get-paid?side=friend"
        />
        <Row glyph="users-three" title="Split a bill" sub="One link for each person" href="/split" />
      </View>
    </View>
  )
}
