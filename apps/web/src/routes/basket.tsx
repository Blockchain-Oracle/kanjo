import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { Basket } from '@/ui/basket'
export const Route = createFileRoute('/basket')({
  validateSearch: z.object({ resume: z.string().optional().catch(undefined) }),
  component: BasketPage,
})
function BasketPage() {
  const { resume } = Route.useSearch()
  return <Basket resume={resume} />
}
