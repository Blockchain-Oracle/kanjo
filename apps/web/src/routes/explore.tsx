import { CATEGORIES } from '@kanjo/domain'
import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { useView } from '@/lib/view'
import { Discover } from '@/ui/discovery'
import { Screen } from '@/ui/screen'
import { Watchlist } from '@/ui/wallet-blocks'

export const Route = createFileRoute('/explore')({
  validateSearch: z.object({ category: z.enum(CATEGORIES).optional().catch(undefined) }),
  component: Explore,
})
function Explore() {
  const { category } = Route.useSearch()
  const view = useView()
  return (
    <Screen kind="root" tab="explore" title="Markets">
      <div className="explore-page markets-split">
        <Discover key={category} category={category} />
        {/* From 1200 px, the design's Markets keeps the watchlist beside the market lists. */}
        <aside className="markets-side" aria-label="Watchlist">
          <Watchlist view={view} seeAll={false} />
        </aside>
      </div>
    </Screen>
  )
}
