import { useAlerts, alertLink } from '@kanjo/api-client'
import { alertLabels, shortAddress } from '@kanjo/domain'
import { router } from 'expo-router'
import { View, TextInput, useWindowDimensions, Pressable } from 'react-native'
import { api, queries } from '@/lib/api'
import { useAlertWallet } from '@/lib/alerts'
import { useView } from '@/lib/view'
import { useEmber } from '@/lib/theme'
import { Sheet } from './sheet'
import { Button, amountSize, Logo, PriceCredit, TerminalCredit } from './parts'
import { T, FACE } from './text'

function Choices({ items }: { items: [string, boolean, () => void][] }) {
  const p = useEmber()
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {items.map(([label, on, select]) => (
        <Pressable
          key={label}
          onPress={select}
          accessibilityRole="button"
          accessibilityState={{ selected: on }}
          style={{
            minHeight: 44,
            paddingHorizontal: 10,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 25,
            backgroundColor: on ? p.fg : p.inset,
            flexGrow: 1,
          }}
        >
          <T role="label" style={{ color: on ? p.surface : p.fg }}>
            {label}
          </T>
        </Pressable>
      ))}
    </View>
  )
}
type Props = { asset: string; symbol: string; image?: string | null; close: () => void }
export function AssetAlert(props: Props) {
  const wallet = useAlertWallet()
  return <RuleEditor {...props} wallet={wallet} key={wallet} />
}
function RuleEditor({ asset, symbol, image, close, wallet }: Props & { wallet: string }) {
  const view = useView(),
    p = useEmber()
  const { seed, then } = alertLink({ asset })
  const width = useWindowDimensions().width
  const a = useAlerts(api, queries, wallet, view, seed)
  const { rule, latest } = a
  return (
    <Sheet open onClose={close} locked={a.busy} title={a.saved ? 'Alert saved' : 'Alert for ' + symbol}>
      <View style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <Logo symbol={symbol} src={image} size={40} />
          <View style={{ flex: 1 }}>
            <T role="rowTitle">{symbol}</T>
            <T role="rowSub">Mainnet · {asset.length > 24 ? shortAddress(asset) : asset}</T>
          </View>
          {latest ? (
            <T role="title" numberOfLines={1} adjustsFontSizeToFit style={{ maxWidth: '48%' }}>
              {a.format(latest.value)}
            </T>
          ) : null}
        </View>
        {!wallet ? (
          <>
            <T role="bodySm">Sign in to save an alert for this asset. You’ll return to its alert settings.</T>
            <Button
              onPress={() => {
                close()
                router.push({ pathname: '/connect', params: { then } })
              }}
            >
              Connect wallet
            </Button>
          </>
        ) : a.saved ? (
          <>
            <T role="bodySm">Find this rule and its history in Alerts. Manage push notifications there too.</T>
            <Button
              onPress={() => {
                close()
                router.push('/alerts')
              }}
            >
              View alerts
            </Button>
            <Button kind="secondary" onPress={close}>
              Back to {symbol}
            </Button>
          </>
        ) : rule ? (
          <>
            {a.options.length > 1 ? (
              <Choices items={a.options.map((k) => [alertLabels[k], rule.kind === k, () => a.measure(k)])} />
            ) : null}
            <Choices
              items={[
                ['Rises above', rule.comparator === 'above', () => a.patch({ comparator: 'above' })],
                ['Falls below', rule.comparator === 'below', () => a.patch({ comparator: 'below' })],
              ]}
            />
            <View style={{ backgroundColor: p.inset, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 18 }}>
              <T role="rowSub">Threshold · {a.unit}</T>
              <TextInput
                accessibilityLabel={'Threshold in ' + a.unit}
                keyboardType="decimal-pad"
                returnKeyType="done"
                placeholder="0.00"
                placeholderTextColor={p.fg2}
                editable={!a.busy}
                maxLength={37}
                multiline
                submitBehavior="blurAndSubmit"
                style={{
                  letterSpacing: 0,
                  fontFamily: FACE[500],
                  fontVariant: ['tabular-nums'],
                  fontSize: Math.min(width < 360 ? 26 : 30, amountSize(rule.threshold.length, width, 38)),
                  color: p.fg,
                  minHeight: 50,
                }}
                value={rule.threshold}
                onChangeText={(v) => a.patch({ threshold: v.replace(',', '.') })}
              />
            </View>
            {latest ? (
              <Choices
                items={[-10, -5, 5, 10].map((n) => [(n > 0 ? '+' : '') + n + '%', false, () => a.relative(n)])}
              />
            ) : null}
            <Choices
              items={[
                ['Once', rule.frequency === 'once', () => a.patch({ frequency: 'once' })],
                ['Repeat', rule.frequency === 'repeat', () => a.patch({ frequency: 'repeat' })],
              ]}
            />
            {a.problems || (rule.threshold && a.invalid) ? (
              <T role="rowSub" accessibilityLiveRegion="polite" tone="fail">
                {a.problems || a.invalid}
              </T>
            ) : null}
            {a.reading.isError ? (
              <Button kind="secondary" onPress={() => void a.reading.refetch()}>
                Retry reading
              </Button>
            ) : (
              <Button busy={a.busy} disabled={!a.ready} onPress={a.save}>
                {a.reading.isLoading ? 'Checking market…' : 'Save alert'}
              </Button>
            )}
            {latest ? <PriceCredit at={latest.at} locale={view.locale} /> : null}
            {latest?.source === 'GeckoTerminal' ? <TerminalCredit at={latest.at} locale={view.locale} /> : null}
          </>
        ) : null}
      </View>
    </Sheet>
  )
}
