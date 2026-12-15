import { useLocalSearchParams } from 'expo-router'

import { SplitGroup } from '@/ui/split'

export default function Split() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <SplitGroup key={id} id={id} />
}
