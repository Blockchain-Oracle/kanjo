/**
 * Connect wallet (S02 checks 21, 22, 26), as the board draws it per platform: on Android a wallet
 * on this phone (MWA), Seed Vault (Seeker Connect) or a new wallet from Google; on iOS a wallet app
 * by deeplink, or a new wallet from Apple or Google. Connecting signs in with SIWS in the same
 * approval where the wallet can. Returns to the screen that asked (`then`, an internal path only).
 * One sheet over that screen from start to finish: its contents change, and it never opens a second.
 */
import { Unreachable, sayProblem } from '@kanjo/api-client'
import {
  causeOf,
  connectedWords,
  isInternalPath,
  isTestWallet,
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
import { prefs, useActiveWallet, usePrefs } from '@/lib/prefs'
import { useEmber } from '@/lib/theme'
import { GoogleMark, KanjoMark, Icon, WalletMark } from '@/ui/marks'
import { Avatar, Button, Option, Problem, Row, RowIcon, TextButton } from '@/ui/parts'
import { SheetPage } from '@/ui/sheet'
import { T } from '@/ui/text'
import { WALLET_APPS, cancelWalletRequest } from '@/wallets/deeplink'
import { isRejection } from '@/wallets/errors'
import { platformWallets } from '@/wallets/platform'
import { useTestWallet } from '@/wallets/use-test-wallet'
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
  // Your own wallet connects on the network in use, or on Mainnet when a test wallet is what's in use.
  const prefsNow = usePrefs()
  const active = useActiveWallet()
  const cluster = isTestWallet(active) ? 'mainnet' : prefsNow.cluster
  const test = useTestWallet()
  const [phase, setPhase] = useState<Phase>({ kind: 'choose' })
  // Making a wallet is its own component, so going there and back must not slide the sheet in again.
  const [settled, setSettled] = useState(false)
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
  const finish = (target = then) => {
    if (target) router.dismissTo(target as Href)
    else if (router.canGoBack()) router.back()
    else router.replace('/')
  }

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

  // It opens filled, so a person sent here for test money has nothing left to fetch.
  const tryTestWallet = async () => {
    attempt.current += 1
    setPhase({ kind: 'choose' })
    if (await test.open()) finish(then?.startsWith('/test-funds') ? '/' : (then ?? '/'))
  }

  const choose = (method: Method) => {
    if (method.id === 'google' || method.id === 'apple') {
      if (availability(method.id).disabled) return
      setSettled(true)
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
        onConfirmed={(result) => {
          if (result.signedIn) finish(then ?? '/')
          else setPhase({ kind: 'connected', ...result, before: phase.before })
        }}
        onCancel={(problem) => setPhase(problem ? { kind: 'failed', message: problem } : { kind: 'choose' })}
      />
    )
  }

  if (phase.kind === 'connected') {
    const words = connectedWords(phase.address, phase.before, clusterName(cluster))
    return (
      <SheetPage title={words.title} settled={settled} onClose={() => finish()}>
        <View style={{ gap: 16 }}>
          <T role="body" tone="fg2">
            {words.body}
          </T>
          <Row
            inset
            lead={<Avatar address={phase.address} />}
            title="Connected wallet"
            sub={shortAddress(phase.address)}
          />
          {phase.signedIn ? null : (
            <T role="bodySm">{`You didn't sign in, so requests and alerts will ask you to sign first. Balances and paying work without it.`}</T>
          )}
          <Button onPress={() => finish()}>{then && then !== '/' ? 'Continue' : 'Done'}</Button>
        </View>
      </SheetPage>
    )
  }

  const apps = platformWallets.methods.find((method) => method.id === 'wallet-app')
  const waiting = phase.kind === 'connecting'
  const picking = phase.kind === 'apps' && !!apps
  return (
    <SheetPage
      title={waiting ? undefined : picking ? 'Choose a wallet app' : 'Connect wallet'}
      label={waiting ? 'Waiting for your wallet' : undefined}
      settled={settled}
      locked={waiting}
      onClose={waiting ? cancel : undefined}
      onBack={picking ? () => setPhase({ kind: 'choose' }) : undefined}
    >
      {waiting ? (
        <Connecting active cluster={cluster} app={phase.app} onCancel={cancel} />
      ) : picking ? (
        <WalletApps cluster={cluster} onPick={(app) => void run(apps, app)} />
      ) : (
        <View style={{ gap: 12 }}>
          {phase.kind === 'rejected' ? (
            <Problem>
              {`${phase.by === 'wallet' ? 'You declined in your wallet.' : 'You cancelled.'} Nothing was connected. Try again or pick another way.`}
            </Problem>
          ) : null}
          {phase.kind === 'failed' ? <Problem>{phase.message}</Problem> : null}
          {test.problem ? <Problem>{test.problem}</Problem> : null}
          <View>
            {isTestWallet(active) && !test.busy ? null : (
              <Row
                glyph="drop"
                title="Try a test wallet"
                sub={test.busy ?? 'Stocks and money to try'}
                subLines={2}
                busy={!!test.busy}
                onPress={() => void tryTestWallet()}
              />
            )}
            {(methods ?? []).map((method) => {
              const option = method.id === 'apple' || method.id === 'google' ? availability(method.id) : null
              // A sign-in Kanjo doesn't have is left out; one we couldn't check stays, with why.
              if (option?.disabled && signIns.data?.[method.id as SignInProvider] === false) return null
              if (method.id === 'apple' && option && !option.disabled) {
                return (
                  <AppleAuthenticationButton
                    key={method.id}
                    buttonType={AppleAuthenticationButtonType.CONTINUE}
                    buttonStyle={
                      theme.name === 'dark'
                        ? AppleAuthenticationButtonStyle.WHITE
                        : AppleAuthenticationButtonStyle.BLACK
                    }
                    cornerRadius={25}
                    style={{ width: '100%', height: 50 }}
                    onPress={() => choose(method)}
                  />
                )
              }
              return (
                <Row
                  key={method.id}
                  glyph={method.glyph}
                  lead={method.id === 'google' ? <RowIcon glyph="google-logo" mark={<GoogleMark />} /> : undefined}
                  title={option?.title ?? method.title}
                  sub={option?.disabled ? option.sub : method.sub}
                  disabled={option?.disabled}
                  onPress={() => choose(method)}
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
          <T role="bodySm">Connecting never moves money.</T>
        </View>
      )}
    </SheetPage>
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
  const p = useEmber()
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
      <SheetPage settled title="Switch accounts" onBack={() => onCancel(null)}>
        <View style={{ gap: 16 }}>
          <T role="body" tone="fg2">
            This account doesn’t use {name}. A different account is signed in on this phone. To use {name}, sign out of
            that account first.
          </T>
          <Button onPress={() => void switchAccount()}>Sign out and choose again</Button>
        </View>
      </SheetPage>
    )
  }
  if (state.step !== 'confirm') {
    return (
      <SheetPage
        settled
        title={state.step === 'creating' ? 'Getting your wallet' : `Opening ${name}`}
        onBack={() => onCancel(null)}
      >
        <View accessibilityState={{ busy: true }} style={{ gap: 12, alignItems: 'center', paddingVertical: 20 }}>
          <Icon name="spinner-gap" size={28} />
          <T role="body" tone="fg2" style={{ textAlign: 'center' }}>
            {state.step === 'creating'
              ? 'This takes a few seconds.'
              : `Sign in with ${name} to create or recover your Kanjo wallet.`}
          </T>
        </View>
      </SheetPage>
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
    <SheetPage settled title="Check your address" onBack={() => onCancel(null)}>
      <View style={{ gap: 16 }}>
        {problem ? <Problem>{problem}</Problem> : null}
        <T role="body" tone="fg2">
          If you’ve used Kanjo before, check that this is the address you recognise. Requests and deposits go here.
        </T>
        <View style={{ backgroundColor: p.inset, borderRadius: 18, padding: 16 }}>
          <T role="mono" selectable>
            {state.address}
          </T>
        </View>
        <T role="bodySm">
          Use the same {name} account to return to this wallet. You’ll approve each payment separately.
        </T>
        <View style={{ gap: 8 }}>
          <Button busy={signing} onPress={() => void submit()}>
            {signing ? 'Signing in' : 'Confirm this address'}
          </Button>
          {signing ? null : (
            <Button kind="plain" onPress={() => void switchAccount()}>
              Choose another account
            </Button>
          )}
        </View>
      </View>
    </SheetPage>
  )
}
