import { router } from 'expo-router'

import { Button, Moment } from '@/ui/parts'
import { Screen } from '@/ui/screen'

export default function NotFound() {
  return (
    <Screen
      kind="pushed"
      title=""
      fixedBar
      dock={
        <>
          <Button href="/">Go to Home</Button>
          <Button kind="plain" onPress={() => router.replace('/scan')}>
            Scan a code
          </Button>
        </>
      }
    >
      <Moment glyph="link-break" title="This page isn’t here">
        The link may be old or incomplete.
      </Moment>
    </Screen>
  )
}
