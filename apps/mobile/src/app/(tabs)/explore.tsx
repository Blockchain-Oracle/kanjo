import { Discover } from '@/ui/discovery'
import { Screen } from '@/ui/screen'

export default function Explore() {
  return (
    <Screen kind="root" title="Explore" withNav refresh>
      <Discover />
    </Screen>
  )
}
