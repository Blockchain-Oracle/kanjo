# Kanjo site

The [homepage](app/index.html/home.html), [product tour](app/explore.html/tour.html), [recorded checkout](app/%28home%29/demo/page.tsx) and [guide](content/docs) use Next.js static export with Fumadocs. The website is a separate workspace from the wallet in `apps/web`.

Run `npm ci` at the repository root, then `npm run dev -w @kanjo/site`. Open [the homepage](http://localhost:3000/), [tour](http://localhost:3000/explore.html) or [guide](http://localhost:3000/docs).

Set `NEXT_PUBLIC_KANJO_APP_URL` at build time to point the landing page and guide at a matching wallet preview. For Docker previews, pass `--build-arg NEXT_PUBLIC_KANJO_APP_URL=http://127.0.0.1:49317`. The public build defaults to the deployed wallet and shows its QR code. A local preview omits the public QR code.

The wallet help center lives at [/docs](content/docs/index.mdx). The developer reader opens at [/docs/build](content/docs/build/index.mdx). Both use the same static search index. **You → Data and help → Help center** in the wallet links back to the guide. Set `VITE_KANJO_SITE_URL` for the web client and `EXPO_PUBLIC_KANJO_SITE_URL` for mobile to your site origin during development. Use a phone-reachable address or Android USB port forwarding for device tests.

## Home and product tour

The [HTML renderer](lib/landing.ts) resolves the wallet address and includes the public QR only for a matching destination. The two GET routes produce `out/index.html` and `out/explore.html`. Nginx serves the former at `/`. Use ordinary anchors back to these standalone pages so the guide never requests React route data for them.

The dial, request example and NVDAx chart use a dated [price snapshot](public/landing/prices.js) from the wallet API. The eight currencies share four historical series. Update the visible dates and initial prices in the homepage together with a replacement snapshot. The recording dates refer to the clips themselves. No wallet settings change in either walkthrough.

## Build and check

```sh
npm run build -w @kanjo/site
npm run typecheck -w @kanjo/site
npm run lint:check -w @kanjo/site
docker build -t kanjo-site:local -f apps/site/Dockerfile .
docker run --rm -p 127.0.0.1:8080:8080 kanjo-site:local
```

Nginx serves the exported `out/` directory. Check `/`, `/demo`, `/docs`, `/docs/payments/shop`, `/api/search`, `/llms.txt`, `/llms-full.txt` and `/llms.mdx/docs.md`. Turn the dial, scrub the chart, edit the request amount, switch recordings and close the phone dialog with Escape. Follow the Shop link to the tour and the brand back home. From Help, search for “counters”, “swap”, “borrow” and “alerts”. Enter should take you directly to the right heading. A missing path should serve the branded 404.

## Keeping the guide current

Edit MDX in `content/docs` and order links in the matching `meta.json`. Update the groups in `lib/guide.ts` for new topics. The build checks all articles have navigation. For product screens, include both the 390 and 1920 versions in `public/screens` and register accurate alt text in `components/guide.tsx`. The [diagram sources](../../.github/diagrams) serve both the guide and the root README. Check named actions against the app, including sign-in and network prerequisites. Only link a public artifact once it has been published and tested.
