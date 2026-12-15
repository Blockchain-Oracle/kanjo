import { useLocalSearchParams } from 'expo-router'
import { LiveBill } from '@/ui/live-bill'
export default function Request() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <LiveBill key={id} id={id} />
}
