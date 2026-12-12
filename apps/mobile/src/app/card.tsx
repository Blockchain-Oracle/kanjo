import { Platform } from 'react-native'

import { Later } from '@/ui/screen'

export default function Screen() {
  return (
    <Later
      title="Card top-up"
      line={`Adding money by card or ${Platform.OS === 'ios' ? 'Apple Pay' : 'Google Pay'} arrives in a later build.`}
    />
  )
}
