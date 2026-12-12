import {
  BaseUnitsSchema,
  CLUSTERS,
  ClusterSchema,
  FiatCurrencySchema,
  PublicIdSchema,
  lockedFiat,
  statusText,
  usdcAmount,
} from '@kanjo/domain'
import { z } from 'zod'

const request = z.object({
  id: PublicIdSchema,
  cluster: ClusterSchema,
  recipient: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{4}…[1-9A-HJ-NP-Za-km-z]{4}$/),
  fiatMinor: BaseUnitsSchema,
  fiatCurrency: FiatCurrencySchema,
  usdcBase: BaseUnitsSchema,
  expiresAt: z.iso.datetime(),
  status: z.enum(['open', 'paying', 'checking', 'paid', 'cancelled', 'expired', 'underpaid']),
  receiptId: PublicIdSchema.nullable(),
})
// Resolve only against the configured public API. Never forward cookies, arbitrary page
// paths or query strings, or include user-entered notes and wallet balances in a preview.
const apiOrigin = new URL(process.env.KANJO_API_ORIGIN ?? 'https://api.kanjo.84.46.247.92.sslip.io').origin
const webOrigin = new URL(process.env.APP_ORIGIN ?? 'https://app.kanjo.84.46.247.92.sslip.io').origin
const fallback = { title: 'Kanjo · Payment request', description: 'Open Kanjo to check the amount, network and payment status.' }
async function details(id: string) {
  if (!PublicIdSchema.safeParse(id).success) return fallback
  try {
    const response = await fetch(apiOrigin + '/v1/requests/' + id, { redirect: 'error', signal: AbortSignal.timeout(1800) })
    if (!response.ok) return fallback
    const bill = request.parse(await response.json())
    if (bill.id !== id || (bill.status === 'paid' && !bill.receiptId)) return fallback
    const status = bill.status === 'open' && Date.parse(bill.expiresAt) <= Date.now() ? 'expired' : bill.status
    const amount = usdcAmount(bill.usdcBase)
    const title = status === 'open' ? 'Pay ' + amount : status === 'paid' ? 'Receipt · ' + amount : statusText[status]
    const network = CLUSTERS[bill.cluster].label
    const description = lockedFiat(bill.fiatMinor, bill.fiatCurrency, 'en-US') + ' · To ' + bill.recipient + ' · Solana ' + network
    return { title: title + ' · ' + network, description }
  } catch {
    return fallback
  }
}
function escape(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}
export async function requestPreview(indexHtml: string, id: string) {
  const { title, description } = await details(id)
  const meta: Record<string, string> = {
    'og:site_name': 'Kanjo',
    'og:type': 'website',
    'og:title': title,
    'og:description': description,
    'og:image': webOrigin + '/icon-512.png',
    'og:image:width': '512',
    'og:image:height': '512',
    'og:image:alt': 'Kanjo',
  }
  if (PublicIdSchema.safeParse(id).success) meta['og:url'] = webOrigin + '/r/' + id
  const tags = Object.entries(meta).map(([name, value]) => '<meta property="' + name + '" content="' + escape(value) + '">')
  return indexHtml
    .replace('<title>Kanjo</title>', '<title>' + escape(title) + ' · Kanjo</title>')
    .replace(/<meta name="description"[^>]*>/, '<meta name="description" content="' + escape(description) + '">')
    .replace(
      '</head>',
      tags.join('\n') + '\n<meta name="robots" content="noindex, nofollow"><meta name="twitter:card" content="summary"></head>',
    )
}
