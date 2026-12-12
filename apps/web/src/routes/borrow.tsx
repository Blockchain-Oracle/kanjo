import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { Loans } from '@/ui/loans'
export const Route = createFileRoute('/borrow')({
  validateSearch: z.object({ vault: z.coerce.number().int().positive().catch(-1) }),
  component: Borrow,
})
function Borrow() {
  return <Loans vaultId={Route.useSearch().vault} />
}
