/**
 * Connect a wallet (S02 checks 21, 22, 26), as the board draws it per platform: on Android a wallet
 * on this phone (MWA), Seed Vault (Seeker Connect) or a new wallet from Google; on iOS a wallet app
 * by deeplink, or a new wallet from Apple or Google. Connecting signs in with SIWS in the same
 * approval where the wallet can. Returns to the screen that asked (`then`, an internal path only).
 */
import { Unreachable, sayProblem } from '@kanjo/api-client'
import { causeOf, isInternalPath, shortAddress, type ClusterId } from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams, type Href } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { Animated, AppState, Easing, Linking, View } from 'react-native'

import { queries } from '@/lib/api'
import { clusterName } from '@/lib/format'
import { usePrefs } from '@/lib/prefs'
import { useEmber } from '@/lib/theme'
import { CometMark, Icon } from '@/ui/marks'
import { Avatar, Button, Card, ClusterChip, Label, Option, Problem, StatusBlock } from '@/ui/parts'
import { Screen } from '@/ui/screen'
import { Sheet } from '@/ui/sheet'
import { T } from '@/ui/text'
import { WALLET_APPS, cancelWalletRequest } from '@/wallets/deeplink'
import { isRejection } from '@/wallets/errors'
import { platformWallets } from '@/wallets/platform'
import { usePrivyCreate, type SignInProvider } from '@/wallets/privy'
import { Declined, type Method, type WalletAppId } from '@/wallets/types'

type Phase =
  | { kind: 'choose' }
  | { kind: 'apps' }
  | { kind: 'connecting'; app?: WalletAppId }
  /** `wallet`: the wallet said no. `you`: Kanjo's own Cancel. */
  | { kind: 'rejected'; by: 'wallet' | 'you' }
  | { kind: 'failed'; message: string }
  | { kind: 'create'; provider: SignInProvider }
  | { kind: 'connected'; address: string; signedIn: boolean }

export default function Connect() {
  const params = useLocalSearchParams<{ then?: string }>()
  const then = isInternalPath(params.then) ? params.then : undefined
  const { cluster } = usePrefs()
  const [phase, setPhase] = useState<Phase>({ kind: 'choose' })
  const attempt = useRef(0)
  // Which sign-ins Privy has on: one that is off is shown with why, never offered (plan §11.1).
  const signIns = useQuery(queries.signInMethods())
  const signInOff = (id: Method['id']) => (id === 'google' || id === 'apple') && signIns.data?.[id] === false
  // The ways this phone has (Seed Vault only on a Seeker); the list draws once known, so no row pops in.
  const [methods, setMethods] = useState<readonly Method[] | null>(null)
  useEffect(() => {
    let live = true
    void platformWallets.available().then((list) => {
      if (live) setMethods(list)
    })
    return () => {
      live = false
    }
  }, [])

  // Back to where the person was headed if it is under this screen (Home), otherwise in this screen's place.
  const finish = (target?: string) => router.dismissTo((target ?? then ?? '/') as Href)
  const toTestFunds = then === '/test-funds' || then?.startsWith('/test-funds?') === true

  const run = async (method: Method, app?: WalletAppId) => {
    const id = ++attempt.current
    setPhase({ kind: 'connecting', app })
    try {
      const result = await platformWallets.connect(method.id, cluster, app)
      if (id !== attempt.current) return
      setPhase({ kind: 'connected', ...result })
    } catch (error) {
      if (id !== attempt.current) return
      setPhase(
        error instanceof Declined || isRejection(error)
          ? { kind: 'rejected', by: 'wallet' }
          : { kind: 'failed', message: problemText(error, signIns.data?.google === true) },
      )
    }
  }

  const choose = (method: Method) => {
    if (method.id === 'google' || method.id === 'apple') setPhase({ kind: 'create', provider: method.id })
    else if (method.id === 'wallet-app') setPhase({ kind: 'apps' })
    else void run(method)
  }

  const cancel = () => {
    attempt.current += 1
    cancelWalletRequest()
    setPhase({ kind: 'rejected', by: 'you' })
  }

  if (phase.kind === 'create') {
    return (
      <CreateWallet
        provider={phase.provider}
        cluster={cluster}
        // As on the board: a new wallet goes on to test funds on Devnet, or where the person was headed.
        onConfirmed={() => finish(then ?? (cluster === 'devnet' ? '/test-funds' : '/'))}
        onCancel={(problem) => setPhase(problem ? { kind: 'failed', message: problem } : { kind: 'choose' })}
      />
    )
  }

  if (phase.kind === 'connected') {
    return (
      <Screen
        kind="pushed"
        title="Connected"
        parent="Back"
        glow="soft"
        dock={
          toTestFunds ? (
            // Home's own words for the next step, and Home within reach.
            <>
              <Button onPress={() => finish()}>Get test funds</Button>
              <Button kind="secondary" onPress={() => finish('/')}>
                Go to Home
              </Button>
            </>
          ) : (
            <Button onPress={() => finish()}>{then && then !== '/' ? 'Continue' : 'Go to Home'}</Button>
          )
        }
      >
        <View style={{ gap: 16 }}>
          <StatusBlock glyph="check" tone="ember" title="Wallet connected">
            {`Kanjo can read this wallet's balances on ${clusterName(cluster)}. Every payment still asks for your approval in the wallet.`}
          </StatusBlock>
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8 }}>
              <Avatar address={phase.address} />
              <View>
                <T role="rowTitle">Connected wallet</T>
                <T role="mono">{shortAddress(phase.address)}</T>
              </View>
            </View>
          </Card>
          {phase.signedIn ? null : (
            <T role="bodySm">{`You didn't sign in, so requests and alerts will ask you to sign first. Balances and paying work without it.`}</T>
          )}
        </View>
      </Screen>
    )
  }

  const apps = platformWallets.methods.find((method) => method.id === 'wallet-app')
  return (
    <Screen kind="pushed" title="Connect a wallet" parent="Back">
      <View style={{ gap: 12 }}>
        {phase.kind === 'rejected' ? (
          <Problem>
            {`${phase.by === 'wallet' ? 'You declined in your wallet.' : 'You cancelled.'} Nothing was connected. Try again or pick another way.`}
          </Problem>
        ) : null}
        {phase.kind === 'failed' ? <Problem>{phase.message}</Problem> : null}
        <T role="bodySm">Kanjo never holds your funds. Your wallet approves every payment.</T>
        <View style={{ gap: 12 }}>
          {(methods ?? []).map((method) => (
            <Option
              key={method.id}
              glyph={method.glyph}
              title={method.title}
              sub={signInOff(method.id) ? 'Not available in Kanjo yet' : method.sub}
              facts={method.chip ? [method.chip] : []}
              chevron
              disabled={signInOff(method.id)}
              onSelect={() => choose(method)}
            />
          ))}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Label>Network</Label>
          <ClusterChip cluster={cluster} />
        </View>
      </View>
      {/* One sheet for picking the wallet app and waiting on it: iOS drops a modal presented while another is still closing. */}
      <Sheet
        open={phase.kind === 'apps' || phase.kind === 'connecting'}
        onClose={phase.kind === 'connecting' ? cancel : () => setPhase({ kind: 'choose' })}
        locked={phase.kind === 'connecting'}
        title={phase.kind === 'apps' ? 'Wallet app' : undefined}
        label={phase.kind === 'connecting' ? 'Waiting for your wallet' : undefined}
      >
        {phase.kind === 'apps' && apps ? (
          <WalletApps cluster={cluster} onPick={(app) => void run(apps, app)} />
        ) : (
          <Connecting
            active={phase.kind === 'connecting'}
            cluster={cluster}
            app={phase.kind === 'connecting' ? phase.app : undefined}
            onCancel={cancel}
          />
        )}
      </Sheet>
    </Screen>
  )
}

/**
 * What went wrong, said for a person. Only our own words reach the screen: the server's message, a
 * WalletProblem we wrote, or the sentences here; never a wallet library's or the platform's raw text.
 */
function problemText(error: unknown, google: boolean) {
  if ((error as { code?: unknown }).code === 'ERROR_WALLET_NOT_FOUND')
    return google
      ? 'No wallet app on this phone answered. Install a Solana wallet app such as Phantom or Solflare, or create a wallet with Google.'
      : 'No wallet app on this phone answered. Install a Solana wallet app such as Phantom or Solflare from Google\u00a0Play, then try again.'
  if (causeOf(error, Unreachable))
    return "Couldn't reach Kanjo, so nothing was connected. Check your connection, then try again."
  return `${sayProblem(error, "Your wallet didn't finish connecting.")} Nothing was connected. Try again or pick another way.`
}

/** iOS: which wallet app "Wallet app" opens. Backpack's deeplinks reach Solana Mainnet only. */
function WalletApps({ cluster, onPick }: { cluster: ClusterId; onPick: (app: WalletAppId) => void }) {
  return (
    <View style={{ gap: 12 }}>
      {(Object.keys(WALLET_APPS) as WalletAppId[]).map((app) => {
        const wallet = WALLET_APPS[app]
        const reaches = wallet.clusters.includes(cluster)
        return (
          <Option
            key={app}
            glyph="device-mobile"
            title={wallet.name}
            sub={reaches ? 'Opens the app and comes back here' : 'Solana\u00a0Mainnet only'}
            chevron
            disabled={!reaches}
            onSelect={() => onPick(app)}
          />
        )
      })}
    </View>
  )
}

/**
 * Waiting on the wallet: closes only through Cancel, which ends the attempt (check 12). When a
 * deeplink wallet hands back to Kanjo without an answer, it most likely isn't installed (its link
 * opened the website): say so and offer its App Store page (check 20).
 */
function Connecting({
  active,
  cluster,
  app,
  onCancel,
}: {
  active: boolean
  cluster: ClusterId
  app?: WalletAppId
  onCancel: () => void
}) {
  const p = useEmber()
  const [shimmer] = useState(() => new Animated.Value(0))
  const [unanswered, setUnanswered] = useState<WalletAppId | null>(null)
  useEffect(() => {
    if (!active) return
    const loop = Animated.loop(
      Animated.timing(shimmer, {
        toValue: 1,
        duration: 1400,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      }),
    )
    loop.start()
    return () => loop.stop()
  }, [active, shimmer])
  useEffect(() => {
    if (!active || !app) return
    let left = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') left = true
      // A wallet's answer arrives with the return; a second later there is none.
      else if (left) timer = setTimeout(() => setUnanswered(app), 1200)
    })
    return () => {
      subscription.remove()
      clearTimeout(timer)
      setUnanswered(null)
    }
  }, [active, app])
  const wallet = unanswered ? WALLET_APPS[unanswered] : null
  const disc = {
    width: 56,
    height: 56,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: p.inset,
  } as const
  return (
    <View style={{ gap: 12, alignItems: 'center' }}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 8, paddingBottom: 4 }}
      >
        <View style={disc}>
          <CometMark width={30} />
        </View>
        <View style={{ width: 64, height: 2, overflow: 'hidden', backgroundColor: p.inset }}>
          <Animated.View
            style={{
              width: 64,
              height: 2,
              backgroundColor: p.ember,
              opacity: shimmer.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.35, 1] }),
              transform: [{ translateX: shimmer.interpolate({ inputRange: [0, 1], outputRange: [-32, 32] }) }],
            }}
          />
        </View>
        <View style={disc}>
          <Icon name="wallet" size={32} />
        </View>
      </View>
      <T role="title" accessibilityRole="header" style={{ textAlign: 'center' }}>
        Approve the connection
      </T>
      <T role="bodySm" style={{ textAlign: 'center' }}>
        Your wallet asks to share its address with Kanjo on {clusterName(cluster)}. Connecting never moves funds.
      </T>
      {wallet ? (
        <>
          <View accessibilityLiveRegion="polite" style={{ alignSelf: 'stretch' }}>
            <Problem>{`${wallet.name} didn't answer. If it isn't on this phone, get it from the App Store, or cancel and pick another way.`}</Problem>
          </View>
          <Button
            kind="tonal"
            trailing="arrow-square-out"
            style={{ alignSelf: 'stretch' }}
            onPress={() => void Linking.openURL(wallet.store)}
            label={`Get ${wallet.name} on the App Store, opens the App Store`}
          >
            {`Get ${wallet.name}`}
          </Button>
        </>
      ) : null}
      <Button kind="secondary" onPress={onCancel} style={{ alignSelf: 'stretch' }}>
        Cancel
      </Button>
    </View>
  )
}

/**
 * As on the board: "Create one with Google" (or Apple) goes straight to the sign-in, and the one
 * Kanjo screen is "Your new wallet" with the address to confirm. Until then only a short wait shows.
 */
function CreateWallet({
  provider,
  cluster,
  onConfirmed,
  onCancel,
}: {
  provider: SignInProvider
  cluster: ClusterId
  onConfirmed: () => void
  onCancel: (problem: string | null) => void
}) {
  const { state, confirm } = usePrivyCreate(provider, cluster)
  const [signing, setSigning] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const name = provider === 'apple' ? 'Apple' : 'Google'

  const failed = state.step === 'failed' ? state.problem : null
  useEffect(() => {
    if (failed) onCancel(failed)
  }, [failed, onCancel])

  if (state.step !== 'confirm') {
    return (
      <Screen kind="pushed" title="Connect a wallet" parent="Back">
        <View accessibilityState={{ busy: true }}>
          <StatusBlock
            glyph="spinner-gap"
            title={state.step === 'creating' ? 'Creating your wallet' : `Opening ${name}`}
          >
            {state.step === 'creating'
              ? 'This takes a few seconds.'
              : `Sign in with ${name} to create a wallet you own.`}
          </StatusBlock>
        </View>
      </Screen>
    )
  }

  const submit = async () => {
    setProblem(null)
    setSigning(true)
    try {
      await confirm()
      onConfirmed()
    } catch (error) {
      setProblem(`Couldn't sign in with your new wallet. ${sayProblem(error, 'Try again.')}`)
    } finally {
      setSigning(false)
    }
  }

  return (
    <Screen
      kind="pushed"
      title="Your new wallet"
      parent="Back"
      dock={
        <>
          <Button busy={signing} onPress={() => void submit()}>
            {signing ? 'Signing in' : 'Confirm this address'}
          </Button>
          <Button kind="secondary" onPress={() => onCancel(null)}>
            Use another way
          </Button>
        </>
      }
    >
      <View style={{ gap: 16 }}>
        {problem ? <Problem>{problem}</Problem> : null}
        <StatusBlock glyph="key" tone="ember" title="Check your new address">
          This is the address {name} sign-in recovers on any device. Requests and test funds go here once you confirm
          it.
        </StatusBlock>
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 10 }}>
            <Label>New address</Label>
            <ClusterChip cluster={cluster} />
          </View>
          <T role="mono" selectable style={{ paddingHorizontal: 10, paddingBottom: 12 }}>
            {state.address}
          </T>
        </Card>
        {/* Privy's mobile SDK has no key export; the same sign-in on Kanjo's web app shows it. */}
        <T role="bodySm">
          Only you can approve payments from it. You can export the recovery key from Kanjo on the web with the same{' '}
          {name} sign-in.
        </T>
      </View>
    </Screen>
  )
}
