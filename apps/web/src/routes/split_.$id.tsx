import { createFileRoute } from '@tanstack/react-router'
import { SplitGroup } from '@/ui/split'
export const Route = createFileRoute('/split_/$id')({ component: SplitRoute })
function SplitRoute() {
  const { id } = Route.useParams()
  return <SplitGroup key={id} id={id} />
}
