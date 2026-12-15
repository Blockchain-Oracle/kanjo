/**
 * The app's root: the persisted query cache (S02 check 8), the Ember theme from You (System, Dark or
 * Light), Privy for new wallets, and one stack whose screens draw their own bars, as on the board.
 */
import '../global.css'

import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import * as SystemUI from 'expo-system-ui'
import { useEffect } from 'react'
import { useColorScheme } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'

import { persistOptions, queryClient } from '@/lib/api'
import { resolveTheme, usePrefs } from '@/lib/prefs'
import { ThemeContext, palette } from '@/lib/theme'
import { NotificationLinks } from '@/lib/notifications'
import { KanjoPrivy } from '@/wallets/privy'

import { useWidgetSync } from '@/widgets/sync'
import { LiveMonitor } from '@/widgets/live'

function Widgets() {
  useWidgetSync()
  return <LiveMonitor />
}

export default function Root() {
  const { theme } = usePrefs()
  const system = useColorScheme()
  const name = resolveTheme(theme, system)
  const p = palette(name)

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(p.surface)
  }, [p.surface])

  return (
    <SafeAreaProvider>
      <ThemeContext.Provider value={p}>
        <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
          <KanjoPrivy>
            <NotificationLinks />
            <Widgets />
            <StatusBar style={name === 'dark' ? 'light' : 'dark'} />
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: p.surface } }}>
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="welcome" options={{ animation: 'fade' }} />
              {/* A page, not a modal: iOS shows everything opened from a modal as a floating card. */}
              <Stack.Screen name="scan" options={{ animation: 'slide_from_bottom' }} />
              {/* Sheets over the page that opened them; each draws its own scrim and panel (ui/sheet.tsx). */}
              {(['connect', 'add', 'receive', 'test-funds'] as const).map((name) => (
                <Stack.Screen
                  key={name}
                  name={name}
                  options={{
                    presentation: 'transparentModal',
                    animation: 'none',
                    contentStyle: { backgroundColor: 'transparent' },
                  }}
                />
              ))}
            </Stack>
          </KanjoPrivy>
        </PersistQueryClientProvider>
      </ThemeContext.Provider>
    </SafeAreaProvider>
  )
}
