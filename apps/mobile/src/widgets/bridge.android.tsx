import { COINGECKO_CREDIT_URL } from '@kanjo/domain'
import {
  getWidgetInfo,
  requestWidgetUpdate,
  requestPinWidget,
  registerWidgetTaskHandler,
  ImageWidget,
  SvgWidget,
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
  const spark = info.width >= 244 && market && data.spark
  const tone = (direction: number) => (direction > 0 ? (dark ? '#60DE99' : '#007439') : direction < 0 ? (dark ? '#FF9589' : '#BD291B') : fg)
  const short = info.height < 158
  const space = short ? 7 : 14
  const tap = market ? data.priceLink : 'kanjo:///portfolio'
  const text = (value: string, size: number, bold = false, muted = false, url?: string, direction = 0) => (
    <TextWidget
      {...(url ? open(url) : {})}
      text={value}
      maxLines={1}
      style={{
        fontSize: size,
        fontWeight: bold ? 'bold' : 'normal',
        color: muted ? dim : tone(direction),
        width: 'match_parent',
        adjustsFontSizeToFit: true,
      }}
    />
  )
  const stale = market ? data.marketStale : data.stale,
    stamp = market ? data.marketStamp : data.stamp
  const credit = 'Price data by CoinGecko'
  const button = (label: string, to: string) => (
    <FlexWidget style={{ flex: 1, paddingVertical: 6, alignItems: 'center' }} {...open(to)}>
      <TextWidget text={label} style={{ fontSize: 11, fontWeight: 'bold', color: fg }} />
    </FlexWidget>
  )
  return (
    <FlexWidget
      style={{
        width: 'match_parent',
        height: 'match_parent',
        flexDirection: 'row',
        padding: space,
        borderRadius: 22,
        backgroundGradient: { from: bg, to: dark ? '#221410' : '#FFF2E7', orientation: 'TL_BR' },
        flexGap: wide ? 14 : 0,
      }}
      {...open(tap)}
    >
      <FlexWidget style={{ flex: 1, height: 'match_parent', justifyContent: 'space-between', flexDirection: 'column' }} {...open(tap)}>
        <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', flexGap: 6, width: 'match_parent' }}>
          {market && data.logo ? (
            <ImageWidget image={data.logo} imageWidth={24} imageHeight={24} style={{ borderRadius: 12 }} />
          ) : (
            <ImageWidget image={data.brand} imageWidth={18} imageHeight={8} />
          )}
          <FlexWidget style={{ flex: 1 }}>
            {text(market ? data.market : data.network + (data.wallet ? '   ' + data.wallet : ''), short ? 11 : 12, true)}
          </FlexWidget>
        </FlexWidget>
        <FlexWidget style={{ width: 'match_parent', flexDirection: 'column', flexGap: short ? 1 : 5 }}>
          {text(market ? data.asset : data.label, short ? 11 : 12, false, true)}
          {text(market ? data.quote : wide ? data.wide : data.small, short ? 20 : 26, true)}
          {text(market ? data.change : data.line, short ? 11 : 12, false, false, undefined, market ? data.trend : data.pnlDirection)}
          {wide && !!data.second ? text(data.second, 11, false, false, undefined, data.realisedDirection) : null}
        </FlexWidget>
        <FlexWidget style={{ width: 'match_parent', flexDirection: 'column', flexGap: short ? 1 : 3 }}>
          {stamp ? text((stale ? 'Saved ' : '') + stamp, short ? 10 : 11, false, true) : null}
          {text(credit, 10, false, true, COINGECKO_CREDIT_URL)}
        </FlexWidget>
      </FlexWidget>

      {spark ? (
        <FlexWidget style={{ width: Math.floor(info.width * 0.4), height: 'match_parent', justifyContent: 'center' }}>
          <SvgWidget
            style={{ width: Math.floor(info.width * 0.38), height: 54 }}
            svg={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 0 124 48"><path d="${data.spark}" stroke="${tone(data.trend)}" stroke-width="2" fill="none"/></svg>`}
          />
        </FlexWidget>
      ) : null}
      {wide ? <FlexWidget style={{ height: 'match_parent', width: 1, backgroundColor: dark ? '#39322F' : '#EAE2D9' }} /> : null}
      {wide ? (
        <FlexWidget
          style={{ height: 'match_parent', width: Math.floor(info.width * 0.39), flexDirection: 'column', justifyContent: 'space-between' }}
        >
          {text(data.heading, 11, false, true)}
          {data.rows.map((row, i) => (
            <FlexWidget
              key={i}
              style={{ flexDirection: 'row', width: 'match_parent', alignItems: 'center', flexGap: 4, marginVertical: short ? 1 : 3 }}
            >
              {row.logo ? (
                <ImageWidget image={row.logo} imageWidth={short ? 16 : 19} imageHeight={short ? 16 : 19} style={{ borderRadius: 10 }} />
              ) : null}
              <FlexWidget style={{ flex: 0.42 }}>{text(row.symbol, 11, true)}</FlexWidget>
              <FlexWidget style={{ flex: 0.58 }}>
                <TextWidget
                  text={row.value}
                  maxLines={1}
                  style={{
                    width: 'match_parent',
                    textAlign: 'right',
                    color: tone(row.direction),
                    fontSize: 11,
                    fontWeight: 'bold',
                    adjustsFontSizeToFit: true,
                  }}
                />
              </FlexWidget>
            </FlexWidget>
          ))}
          <FlexWidget
            style={{ flexDirection: 'row', width: 'match_parent', backgroundColor: dark ? '#312C2A' : '#F2E8DE', borderRadius: 18 }}
          >
            {button('Scan', 'kanjo:///scan')}
            {button('Request', 'kanjo:///request')}
          </FlexWidget>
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
