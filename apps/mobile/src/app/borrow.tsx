import { useLocalSearchParams } from 'expo-router'
import { Loans } from '@/ui/loans'
export default function Borrow() {
  const { vault } = useLocalSearchParams<{ vault?: string }>()
  return <Loans vaultId={vault ? Number(vault) : -1} />
}
