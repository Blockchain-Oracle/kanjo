# Kanjo site

The landing page, [Devnet shop example](app/%28home%29/demo/page.tsx) and [guide](content/docs) use Next.js static export with Fumadocs. The website is a separate workspace from the wallet in `apps/web`.

Run `npm ci` at the repository root, then `npm run dev -w @kanjo/site`. Open [the guide](http://localhost:3000/docs).

## Build and check

```sh
npm run build -w @kanjo/site
npm run typecheck -w @kanjo/site
npm run lint:check -w @kanjo/site
docker build -t kanjo-site:local -f apps/site/Dockerfile .
docker run --rm -p 127.0.0.1:8080:8080 kanjo-site:local
```

Nginx serves the exported `out/` directory. Check `/`, `/demo`, `/docs`, `/docs/payments/shop`, `/api/search`, `/llms.txt`, `/llms-full.txt` and `/llms.mdx/docs.md`. Search for “counters” and open the shop page. A missing path should serve the branded 404.

## Keeping the guide current

Edit MDX in `content/docs` and order links in the matching `meta.json`. For product screens, include both the 390 and 1920 versions in `public/screens` and register accurate alt text in `components/guide.tsx`. The [diagram sources](../../.github/diagrams) serve both the guide and the root README. Check named actions against the app, including sign-in and network prerequisites. Only link a public artifact once it has been published and tested.
