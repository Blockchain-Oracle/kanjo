import { ReceivingSummary } from '@/ui/bill'
/**
 * Connect wallet (S02 checks 21, 22, 26), as the board draws it per platform: on Android a wallet
 * on this phone (MWA), Seed Vault (Seeker Connect) or a new wallet from Google; on iOS a wallet app
 * by deeplink, or a new wallet from Apple or Google. Connecting signs in with SIWS in the same
 * approval where the wallet can. Returns to the screen that asked (`then`, an internal path only).
 */
import { Unreachable, sayProblem } from '@kanjo/api-client'
import {
  causeOf,
  connectedWords,
  isInternalPath,
  providerOption,
  shortAddress,
  SIGN_IN_NAMES,
  type ClusterId,
  type SignInProvider,
} from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'
import {
  AppleAuthenticationButton,
  AppleAuthenticationButtonStyle,
  AppleAuthenticationButtonType,
} from 'expo-apple-authentication'
import { router, useLocalSearchParams, type Href } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { Animated, AppState, Easing, Linking, View } from 'react-native'

import { queries } from '@/lib/api'
import { clusterName } from '@/lib/format'
import { prefs, usePrefs } from '@/lib/prefs'
import { useEmber } from '@/lib/theme'
import { KanjoMark, Icon, WalletMark } from '@/ui/marks'
import { Avatar, Button, Card, ClusterChip, Label, Option, Problem, StatusBlock, TextButton } from '@/ui/parts'
import { Screen } from '@/ui/screen'
import { Sheet } from '@/ui/sheet'
import { T } from '@/ui/text'
import { WALLET_APPS, cancelWalletRequest } from '@/wallets/deeplink'
import { isRejection } from '@/wallets/errors'
import { platformWallets } from '@/wallets/platform'
import { usePrivyCreate } from '@/wallets/privy'
import { Declined, type Connected, type Method, type WalletAppId } from '@/wallets/types'

type Phase =
  | { kind: 'choose' }
  | { kind: 'apps' }
  | { kind: 'connecting'; app?: WalletAppId }
  /** `wallet`: the wallet said no. `you`: Kanjo's own Cancel. */
  | { kind: 'rejected'; by: 'wallet' | 'you' }
  | { kind: 'failed'; message: string }
  | { kind: 'create'; provider: SignInProvider; before: readonly { address: string }[] }
  /** `before`: the wallets on this device when the attempt began, so a second one reads "Wallet added". */
  | { kind: 'connected'; address: string; signedIn: boolean; before: readonly { address: string }[] }

export default function Connect() {
  const params = useLocalSearchParams<{ then?: string }>()
  const then = isInternalPath(params.then) ? params.then : undefined
  const billKind = then === '/request' ? 'request' : then === '/charge' ? 'charge' : null
  const { cluster } = usePrefs()
  const [phase, setPhase] = useState<Phase>({ kind: 'choose' })
  const attempt = useRef(0)
  // Which sign-ins Privy has on: one that is off is shown with why, never offered (plan §11.1).
  const signIns = useQuery(queries.signInMethods())
  const theme = useEmber()
  const availability = (id: SignInProvider) =>
    providerOption(id, signIns.isError ? null : signIns.data?.[id], signIns.isFetching)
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
    const before = prefs.get().wallets
    setPhase({ kind: 'connecting', app })
    try {
      const result = await platformWallets.connect(method.id, cluster, app)
      if (id !== attempt.current) return
      setPhase({ kind: 'connected', ...result, before })
    } catch (error) {
      if (id !== attempt.current) return
      setPhase(
        error instanceof Declined || isRejection(error)
          ? { kind: 'rejected', by: 'wallet' }
          : { kind: 'failed', message: problemText(error, !availability('google').disabled) },
      )
    }
  }

  const choose = (method: Method) => {
    if (method.id === 'google' || method.id === 'apple') {
      if (!availability(method.id).disabled)
        setPhase({ kind: 'create', provider: method.id, before: prefs.get().wallets })
    } else if (method.id === 'wallet-app') setPhase({ kind: 'apps' })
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
        onConfirmed={(result) => {
          if (result.signedIn) finish(then ?? (cluster === 'devnet' ? '/test-funds' : '/'))
          else setPhase({ kind: 'connected', ...result, before: phase.before })
        }}
        onCancel={(problem) => setPhase(problem ? { kind: 'failed', message: problem } : { kind: 'choose' })}
      />
    )
  }

  if (phase.kind === 'connected') {
    const words = connectedWords(phase.address, phase.before, clusterName(cluster))
    return (
      <Screen
        kind="pushed"
        title="Connected"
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
          <StatusBlock glyph="check" tone="ember" title={words.title}>
            {words.body}
          </StatusBlock>
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 0 }}>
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
    <Screen kind="pushed" title={billKind ? 'Receiving wallet' : 'Connect wallet'}>
      <View style={{ gap: 12 }}>
        {phase.kind === 'rejected' ? (
          <Problem>
            {`${phase.by === 'wallet' ? 'You declined in your wallet.' : 'You cancelled.'} Nothing was connected. Try again or pick another way.`}
          </Problem>
        ) : null}
        {phase.kind === 'failed' ? <Problem>{phase.message}</Problem> : null}
        {billKind ? (
          <ReceivingSummary kind={billKind} />
        ) : (
          <T role="bodySm">Use a Solana wallet or create one. Use the same sign-in to get your wallet back.</T>
        )}
        <View style={{ gap: 12 }}>
          {(methods ?? []).map((method) => {
            const option = method.id === 'apple' || method.id === 'google' ? availability(method.id) : null
            if (method.id === 'apple' && option && !option.disabled) {
              return (
                <AppleAuthenticationButton
                  key={method.id}
                  buttonType={AppleAuthenticationButtonType.CONTINUE}
                  buttonStyle={
                    theme.name === 'dark' ? AppleAuthenticationButtonStyle.WHITE : AppleAuthenticationButtonStyle.BLACK
                  }
                  cornerRadius={25}
                  style={{ width: '100%', height: 50 }}
                  onPress={() => choose(method)}
                />
              )
            }
            return (
              <Option
                key={method.id}
                glyph={method.glyph}
                title={option?.title ?? method.title}
                sub={option?.sub ?? method.sub}
                facts={method.chip ? [method.chip] : []}
                chevron
                disabled={option?.disabled}
                onSelect={() => choose(method)}
              />
            )
          })}
          {!signIns.isFetching &&
          methods?.some(
            ({ id }) => (id === 'google' || id === 'apple') && (signIns.isError || signIns.data?.[id] == null),
          ) ? (
            <TextButton onPress={() => void signIns.refetch()}>Retry sign-in options</TextButton>
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <T role="bodySm">Network</T>
          <ClusterChip cluster={cluster} />
        </View>
        {!then && (
          <Button kind="secondary" onPress={() => finish('/')}>
            Look around first
          </Button>
        )}
        {billKind ? (
          <Button kind="secondary" onPress={() => finish()}>
            Back to my draft
          </Button>
        ) : null}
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
      {/* Said once for every row, which then differ only where a wallet can't reach this network (WC #3). */}
      <T role="bodySm">Kanjo opens the app you pick, then comes back here.</T>
      {(Object.keys(WALLET_APPS) as WalletAppId[]).map((app) => {
        const wallet = WALLET_APPS[app]
        const reaches = wallet.clusters.includes(cluster)
        return (
          <Option
            key={app}
            lead={<WalletMark name={app} />}
            title={wallet.name}
            sub={reaches ? undefined : 'Solana\u00a0Mainnet only'}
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
    height: 50,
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
          <KanjoMark size={30} />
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
  onConfirmed: (result: Connected) => void
  onCancel: (problem: string | null) => void
}) {
  const { state, confirm, logout } = usePrivyCreate(provider, cluster)
  const [signing, setSigning] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const name = SIGN_IN_NAMES[provider]

  const failed = state.step === 'failed' ? state.problem : null
  useEffect(() => {
    if (failed) onCancel(failed)
  }, [failed, onCancel])

  const switchAccount = async () => {
    await logout()
    onCancel(null)
  }
  if (state.step === 'switch') {
    return (
      <Screen
        kind="pushed"
        title="Switch accounts"
        dock={
          <>
            <Button onPress={() => void switchAccount()}>Sign out and choose again</Button>
            <Button kind="secondary" onPress={() => onCancel(null)}>
              Go back
            </Button>
          </>
        }
      >
        <StatusBlock glyph="key" title={`This account doesn’t use ${name}`}>
          A different account is signed in on this phone. To use {name}, sign out of that account first.
        </StatusBlock>
      </Screen>
    )
  }
  if (state.step !== 'confirm') {
    return (
      <Screen kind="pushed" title="Connect wallet">
        <View accessibilityState={{ busy: true }}>
          <StatusBlock
            glyph="spinner-gap"
            title={state.step === 'creating' ? 'Getting your wallet' : `Opening ${name}`}
          >
            {state.step === 'creating'
              ? 'This takes a few seconds.'
              : `Sign in with ${name} to create or recover your Kanjo wallet.`}
          </StatusBlock>
        </View>
      </Screen>
    )
  }

  const submit = async () => {
    setProblem(null)
    setSigning(true)
    try {
      onConfirmed(await confirm())
    } catch (error) {
      setProblem(`Couldn't sign in with your wallet. ${sayProblem(error, 'Try again.')}`)
    } finally {
      setSigning(false)
    }
  }

  return (
    <Screen
      kind="pushed"
      title="Your wallet"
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
        <StatusBlock glyph="key" tone="ember" title="Check your address">
          If you’ve used Kanjo before, check that this is the address you recognise. Requests and deposits go here.
        </StatusBlock>
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 10 }}>
            <Label>Wallet address</Label>
            <ClusterChip cluster={cluster} />
          </View>
          <T role="mono" selectable style={{ paddingHorizontal: 10, paddingBottom: 12 }}>
            {state.address}
          </T>
        </Card>
        <T role="bodySm">
          Use the same {name} account to return to this wallet. You’ll approve each payment separately.
        </T>
        {!signing ? (
          <TextButton onPress={() => void switchAccount()}>Sign out and choose another account</TextButton>
        ) : null}
      </View>
    </Screen>
  )
}
