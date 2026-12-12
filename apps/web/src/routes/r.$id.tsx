import { createFileRoute } from '@tanstack/react-router'
import { LiveBill } from '@/ui/bill'
export const Route = createFileRoute('/r/$id')({ component: BillRoute })
function BillRoute() {
  const { id } = Route.useParams()
  return <LiveBill key={id} id={id} />
}
