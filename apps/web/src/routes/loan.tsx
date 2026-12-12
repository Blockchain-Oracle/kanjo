import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { Loans } from '@/ui/loans'
export const Route = createFileRoute('/loan')({
  validateSearch: z.object({
    vault: z.coerce.number().int().positive().optional().catch(-1),
    id: z.coerce.number().int().positive().optional().catch(-1),
  }),
  component: Loan,
})
function Loan() {
  const { vault, id } = Route.useSearch()
  return <Loans vaultId={vault} positionId={id} existing />
}
