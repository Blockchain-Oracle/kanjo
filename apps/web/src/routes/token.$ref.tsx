import { createFileRoute } from '@tanstack/react-router'

import { Later } from '@/ui/screen'

/** A token or coin page, by CoinGecko id or Solana mint. */
export const Route = createFileRoute('/token/$ref')({
  component: () => (
    <Later kind="pushed" title="Token" line="Token pages with prices, charts and checks arrive in a later build." />
  ),
})
