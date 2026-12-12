import { useLocalSearchParams } from 'expo-router'
import { Basket } from '@/ui/basket'
export default function SharedPage() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <Basket sharedId={id} />
}
