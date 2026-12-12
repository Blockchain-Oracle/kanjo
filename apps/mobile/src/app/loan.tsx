import { useLocalSearchParams } from 'expo-router'
import { Loans } from '@/ui/loans'
export default function Loan() {
  const { vault, id } = useLocalSearchParams<{ vault?: string; id?: string }>()
  return <Loans existing vaultId={Number(vault ?? 0)} positionId={Number(id ?? 0)} />
}
