import { CATEGORIES } from '@kanjo/domain'
import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { Discover } from '@/ui/discovery'
import { Screen } from '@/ui/screen'

export const Route = createFileRoute('/explore')({
  validateSearch: z.object({ category: z.enum(CATEGORIES).optional().catch(undefined) }),
  component: Explore,
})
function Explore() {
  const { category } = Route.useSearch()
  return (
    <Screen kind="root" tab="explore" title="Explore">
      <div className="explore-page">
        <Discover key={category} category={category} />
      </div>
    </Screen>
  )
}
