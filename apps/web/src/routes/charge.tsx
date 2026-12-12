import { createFileRoute } from '@tanstack/react-router'
import { BillEntry } from '@/ui/bill'
export const Route = createFileRoute('/charge')({ component: () => <BillEntry kind="charge" /> })
