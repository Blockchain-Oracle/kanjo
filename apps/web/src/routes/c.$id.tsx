import { createFileRoute } from '@tanstack/react-router'
import { Checkout } from '@/ui/shop'
export const Route = createFileRoute('/c/$id')({ component: Customer })
function Customer() {
  const { id } = Route.useParams()
  return <Checkout key={id} id={id} />
}
