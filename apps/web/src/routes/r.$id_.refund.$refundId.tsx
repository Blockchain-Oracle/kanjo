import { createFileRoute } from '@tanstack/react-router'
import { RefundReceipt } from '@/ui/live-bill'
export const Route = createFileRoute('/r/$id_/refund/$refundId')({ component: RefundRoute })
function RefundRoute() {
  const { id, refundId } = Route.useParams()
  return <RefundReceipt key={id + '/' + refundId} id={id} refundId={refundId} />
}
