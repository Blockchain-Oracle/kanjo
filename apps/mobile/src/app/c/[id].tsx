import { useLocalSearchParams } from 'expo-router'
import { Checkout } from '@/ui/shop'
export default function Counter() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <Checkout key={id} id={id} />
}
