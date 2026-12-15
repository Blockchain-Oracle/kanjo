import { useLocalSearchParams } from 'expo-router'
import { RefundReceipt } from '@/ui/live-bill'
export default function Refund() {
  const { id, refundId } = useLocalSearchParams<{ id: string; refundId: string }>()
  return <RefundReceipt key={id + '/' + refundId} id={id} refundId={refundId} />
}
