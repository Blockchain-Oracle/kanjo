import { useLocalSearchParams } from 'expo-router'
import { LiveBill } from '@/ui/bill'
export default function Request() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <LiveBill key={id} id={id} />
}
