/**
 * Kanjo's web server (plan D10): serves the Vite build, and the two files phones read to
 * open Kanjo links in the app. This is `app.<domain>`, the one host for share links
 * (`/r`, `/c`, `/t`, `/s`, `/b`), so both files must come from here, as JSON, never
 * swallowed by the single-page fallback.
 */
import { requestPreview, refundPreview } from './preview'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const ANDROID_PACKAGE = 'xyz.kanjo.app'
const IOS_BUNDLE_ID = 'xyz.kanjo.app'
const LINK_PATHS = ['/r/*', '/c/*', '/t/*', '/s/*', '/b/*'] as const

const port = Number(process.env.PORT ?? 8080)
const root = process.env.WEB_ROOT ?? path.resolve(process.cwd(), 'dist')
// Public values, not secrets: the release keystore's SHA-256 fingerprints (comma-separated,
// colon hex) and the Apple Developer Team ID.
const androidFingerprints = (process.env.ANDROID_CERT_SHA256 ?? '')
  .split(',')
  .map((value) => value.trim().toUpperCase())
  .filter(Boolean)
const appleTeamId = process.env.APPLE_TEAM_ID?.trim()

const indexHtml = readFileSync(path.join(root, 'index.html'), 'utf8')
const app = new Hono()

app.get('/healthz', (c) => c.text('ok'))

app.get('/.well-known/assetlinks.json', (c) => {
  if (androidFingerprints.length === 0) return c.json({ error: 'release signing fingerprint not set' }, 404)
  return c.json([
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: ANDROID_PACKAGE,
        sha256_cert_fingerprints: androidFingerprints,
      },
    },
  ])
})

app.get('/.well-known/apple-app-site-association', (c) => {
  if (!appleTeamId) return c.json({ error: 'Apple Team ID not set' }, 404)
  return c.json({
    applinks: {
      details: [{ appIDs: [`${appleTeamId}.${IOS_BUNDLE_ID}`], components: LINK_PATHS.map((p) => ({ '/': p })) }],
    },
  })
})

app.get('/r/:id/refund/:refundId', async (c) => {
  c.header('Cache-Control', 'private, no-store')
  c.header('Referrer-Policy', 'no-referrer')
  c.header('X-Robots-Tag', 'noindex, nofollow')
  return c.html(await refundPreview(indexHtml, c.req.param('id'), c.req.param('refundId')))
})

app.get('/r/:id', async (c) => {
  c.header('Cache-Control', 'private, no-store')
  c.header('Referrer-Policy', 'no-referrer')
  c.header('X-Robots-Tag', 'noindex, nofollow')
  return c.html(await requestPreview(indexHtml, c.req.param('id')))
})

// Hashed build assets never change; everything else revalidates.
app.use(
  '/assets/*',
  serveStatic({
    root,
    onFound: (_path, c) => {
      c.header('Cache-Control', 'public, max-age=31536000, immutable')
    },
  }),
)
app.use('*', serveStatic({ root }))
// Any other GET is a client route (including every share link): serve the app shell.
app.get('*', (c) => {
  c.header('Cache-Control', 'no-cache')
  return c.html(indexHtml)
})

const server = serve({ fetch: app.fetch, port }, (info) => console.log(`web listening on :${info.port}`))
process.once('SIGTERM', () => server.close(() => process.exit(0)))
process.once('SIGINT', () => server.close(() => process.exit(0)))
