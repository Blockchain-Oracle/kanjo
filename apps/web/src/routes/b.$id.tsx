import { createFileRoute } from '@tanstack/react-router'
import { Basket } from '@/ui/basket'
export const Route = createFileRoute('/b/$id')({ component: SharedBasket })
function SharedBasket() {
  const { id } = Route.useParams()
  return <Basket sharedId={id} />
}
