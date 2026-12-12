import { Platform } from 'react-native'

import { Later } from '@/ui/screen'

export default function Widget() {
  return Platform.OS === 'ios' ? (
    <Later title="Widgets and Live Activity" line="Your balance widget and a waiting request on the Lock Screen arrive in a later build." />
  ) : (
    <Later title="Home screen widget" line="A balance widget with quick actions arrives in a later build." />
  )
}
