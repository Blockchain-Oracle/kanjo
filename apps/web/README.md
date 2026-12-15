# Kanjo on the web

Kanjo is a Solana wallet for payments and investing. The web wallet lets you browse crypto and tokenized stocks, create a bill in your currency and verify a payment in USDC. Shared links open the same bill on another device.

## Run locally

Install the workspace dependencies and start the API using the [root instructions](../../README.md#run-locally). From the repository root, run the following in a second terminal.

```sh
curl -fsS http://localhost:8787/health
VITE_API_URL=http://localhost:8787 VITE_KANJO_SITE_URL=http://localhost:3000 npm run dev -w @kanjo/web
```

Open the address Vite prints, normally [localhost:5173](http://localhost:5173). The Help center uses the local site on port 3000 in this example. [Public build settings](.env.example) are visible in the browser. Provider keys belong on the API server.

## Try a payment with Android

1. In the browser, choose **Continue with a test wallet**. This opens a Devnet wallet for this browser. Test assets have no cash value. Mainnet uses real assets.
2. Under **Get paid → Friend**, enter a small USD amount. Check the network and recipient before you choose **Create bill**. Anyone with the link can read a public note.
3. Use **Copy link** or show the QR to a different wallet. The [Android walkthrough](../mobile/README.md#check-the-wallet-flow-on-android) covers the wallet connection, faucet and approval. Both clients need the same API and a reachable web origin.
4. Compare the credited USDC and transaction signature in **Activity** on both devices. If the bill expires, create a new one at the current rate. After any approval, check Activity before retrying.

## Code and deployment

- [Wallet registration](src/wallets/registry.ts) handles browser wallets, mobile handoff and Seeker Connect.
- [API access](src/lib/api.ts) keeps market requests and settlement checks on the configured API.
- [Routes](src/routes) include Home, Markets, Pay, Get paid and Activity.
- [The web server](server/index.ts) serves the built app, share previews and Android and iOS link associations.

Build with `npm run build -w @kanjo/web` and run with `npm start -w @kanjo/web`. The server defaults to port 8080. Configure `ANDROID_CERT_SHA256` and `APPLE_TEAM_ID` for app links. See the [template notice](NOTICE) and [Apache 2.0 license](LICENSE).
