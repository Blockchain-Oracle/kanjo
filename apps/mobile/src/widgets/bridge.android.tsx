import { COINGECKO_CREDIT_URL } from '@kanjo/domain'
import {
  getWidgetInfo,
  requestWidgetUpdate,
  requestPinWidget,
  registerWidgetTaskHandler,
  TextWidget,
  FlexWidget,
  type WidgetInfo,
} from 'react-native-android-widget'
import { resolveTheme } from '../lib/prefs'
import { cached, identity, update, type Snapshot } from './snapshot'

const names = ['KanjoBalance', 'KanjoWide', 'KanjoMarket']
const open = (uri: string) => ({ clickAction: 'OPEN_URI', clickActionData: { uri } })
function render(data: Snapshot, info: WidgetInfo) {
  return { light: layout(data, info, 'light'), dark: layout(data, info, 'dark') }
}
function layout(data: Snapshot, info: WidgetInfo, mode: 'dark' | 'light') {
  const dark = resolveTheme(data.theme, mode) === 'dark'
  const bg = dark ? '#0D0D0D' : '#FAFAF7',
    fg = dark ? '#F5F3EC' : '#0B0B0B',
    dim = dark ? '#B8B7B1' : '#545454'
  const market = info.widgetName === 'KanjoMarket'
  const wide = info.width >= 244 && !market
  const short = info.height < 158
  const space = short ? 7 : 14
  const tap = market ? data.priceLink : 'kanjo:///portfolio'
  const text = (value: string, size: number, bold = false, muted = false, url?: string) => (
    <TextWidget
      {...(url ? open(url) : {})}
      text={value}
      maxLines={1}
      style={{
        fontSize: size,
        fontWeight: bold ? 'bold' : 'normal',
        color: muted ? dim : fg,
        width: 'match_parent',
        adjustsFontSizeToFit: true,
      }}
    />
  )
  const stale = market ? data.marketStale : data.stale,
    stamp = market ? data.marketStamp : data.stamp
  const credit = 'Price data by CoinGecko'
  const button = (label: string, to: string) => (
    <TextWidget
      text={label}
      style={{
        width: 'match_parent',
        fontSize: 12,
        fontWeight: 'bold',
        textAlign: 'center',
        backgroundColor: dark ? '#FF824C' : '#FF6219',
        color: '#0B0B0B',
        borderRadius: 24,
        padding: short ? 7 : 14,
      }}
      {...open(to)}
    />
  )
  return (
    <FlexWidget
      style={{
        width: 'match_parent',
        height: 'match_parent',
        flexDirection: 'row',
        padding: space,
        borderRadius: 22,
        backgroundColor: bg,
        flexGap: wide ? 14 : 0,
      }}
      {...open(tap)}
    >
      <FlexWidget style={{ flex: 1, height: 'match_parent', justifyContent: 'space-between', flexDirection: 'column' }} {...open(tap)}>
        <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', flexGap: 6, width: 'match_parent' }}>
          <FlexWidget style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: '#FF6219' }} />
          <FlexWidget style={{ flex: 1 }}>
            {text(market ? data.market : data.network + (data.wallet ? '   ' + data.wallet : ''), short ? 11 : 12, true)}
          </FlexWidget>
        </FlexWidget>
        <FlexWidget style={{ width: 'match_parent', flexDirection: 'column', flexGap: short ? 1 : 5 }}>
          {text(market ? data.asset : data.label, short ? 11 : 12, false, true)}
          {text(market ? data.quote : wide ? data.wide : data.small, short ? 20 : 26, true)}
          {text(market ? data.change : data.line, short ? 11 : 12)}
          {wide && !!data.second ? text(data.second, 11) : null}
        </FlexWidget>
        <FlexWidget style={{ width: 'match_parent', flexDirection: 'column', flexGap: short ? 1 : 3 }}>
          {stamp ? text((stale ? 'Saved ' : '') + stamp, short ? 10 : 11, false, true) : null}
          {text(credit, 10, false, true, COINGECKO_CREDIT_URL)}
        </FlexWidget>
      </FlexWidget>
      {wide ? (
        <FlexWidget
          style={{ height: 'match_parent', width: Math.floor(info.width * 0.39), flexDirection: 'column', justifyContent: 'space-between' }}
        >
          {text(data.heading, 11, true, true)}
          {text(data.firstPrice, 12, true)}
          {text(data.secondPrice, 12, true)}
          {!short ? text(data.thirdPrice, 12, true) : null}
          {button('Request', 'kanjo:///request')}
        </FlexWidget>
      ) : null}
    </FlexWidget>
  )
}
export async function installed() {
  const found = await Promise.all(names.map((widgetName) => getWidgetInfo(widgetName)))
  return found.some((items) => items.length > 0)
}
export async function publish(snapshot: Snapshot) {
  const key = identity()
  await Promise.all(
    names.map((widgetName) =>
      requestWidgetUpdate({ widgetName, renderWidget: (info) => render(identity() === key ? snapshot : cached(), info) }),
    ),
  )
}
export async function pinWidget(wide: boolean, market: boolean) {
  return requestPinWidget({ widgetName: market ? 'KanjoMarket' : wide ? 'KanjoWide' : 'KanjoBalance' })
}
registerWidgetTaskHandler(async ({ widgetAction, widgetInfo, renderWidget }) => {
  if (widgetAction === 'WIDGET_DELETED') return
  const key = identity()
  const data = await Promise.race([
    update().catch(() => cached()),
    new Promise<Snapshot>((resolve) => setTimeout(() => resolve(cached()), 8000)),
  ])
  renderWidget(render(key === identity() ? data : cached(), widgetInfo))
})
