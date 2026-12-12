import { useLocalSearchParams } from 'expo-router'
import { Basket } from '@/ui/basket'
export default function BasketPage() {
  const { resume } = useLocalSearchParams<{ resume?: string }>()
  return <Basket resume={resume} />
}
