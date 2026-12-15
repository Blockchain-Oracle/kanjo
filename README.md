<p align="center">
  <a href="https://kanjo.84.46.247.92.sslip.io">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.png">
      <img src=".github/assets/banner-light.png" alt="Kanjo, a Solana wallet for payments and investing: Get paid, a paid Devnet receipt and the Tesla stock token" width="100%">
    </picture>
  </a>
</p>

<h1 align="center">Kanjo · 勘定</h1>
<p align="center">
  <a href="https://app.kanjo.84.46.247.92.sslip.io"><b>Open web app</b></a> ·
  <a href="apps/site/content/docs/index.mdx"><b>Docs</b></a> ·
  <a href=".github/devnet.md"><b>Devnet transfers</b></a> ·
  <a href="#run-locally"><b>Setup</b></a> ·
  <a href="#android-installation"><b>Android installation</b></a>
</p>

Kanjo is a Solana wallet for friends and shops. A seller can enter a bill in a familiar currency and receive USDC. The buyer can choose a supported holding and approve the exact costs in their wallet. Both parties can check the same receipt.

Built for **Long Tail · CoinGecko API × Superteam Solana · Seeker Mobile Apps**.

## At a glance

| | What you can check |
|---|---|
| Public build | Wallet setup, browsing and Devnet test funds. The newer payment and investment features below need the matching local API and clients. |
| Native clients | Expo and React Native on Android and iOS. Android handles Mobile Wallet Adapter and Seeker Connect. |
| Networks | Solana Devnet uses test assets. Solana Mainnet uses real assets. Requests, balances and receipts stay tied to their own network. |
| Local evidence | 23 finalized Devnet transfers, 19 receipts and one separate refund. [Inspect the transaction records](.github/devnet.md). |
| Verification limits | Mainnet trades, basket orders and loans have unsigned simulations. Physical NFC, Seeker, push, wallet recovery, card purchases and payouts still require device or provider checks. |

**For automated review**, build the site to read [the guide](apps/site/content/docs) as `apps/site/out/llms-full.txt`. The index is `apps/site/out/llms.txt`. Every page also exports as Markdown.

## The problem

A shop prices a sale in dollars or naira. The customer has SOL. Between them are three different questions. What is the bill worth now? Which costs will the wallet actually pay? How can the seller tell that the right amount arrived before handing over the order?

## The idea

Fix the USDC amount once when the seller creates the request. Give the buyer a separate, shorter-lived route quote. Wait for the recipient's finalized USDC credit to issue the receipt.

<table>
  <tr>
    <td width="33%"><img src="apps/site/public/screens/wallet-390.webp" alt="Guest Home with Devnet test funds and search"></td>
    <td width="33%"><img src="apps/site/public/screens/receipt-390.webp" alt="Devnet receipt showing the final USDC credit and SOL costs"></td>
    <td width="33%"><img src="apps/site/public/screens/issuer-390.webp" alt="Tesla stock token with a price chart, Set alert, Buy, Sell and Swap"></td>
  </tr>
  <tr><td>Start as a guest</td><td>Check a paid shop charge</td><td>Trade a stock token</td></tr>
</table>

Development screens from 15 December 2026. [Price data by CoinGecko](https://www.coingecko.com/?utm_source=kanjo&utm_medium=referral).

### A one-cent shop charge

At 12:39:45 UTC, the recorded [CoinGecko rate](apps/site/content/docs/build/data.mdx) was USD 0.9998728274032971 per USDC. USD 0.01 rounded up to 10,002 base units of USDC. The buyer approved a Raydium swap through a wallet on Android. On Devnet at 12:44:18 UTC the shop received exactly **0.010002 USDC**.

| Buyer’s wallet | SOL |
|---|---:|
| Swap input | 0.000453098 |
| Network fee | 0.0000104 |
| Two account deposits | 0.00150895 |
| Total debit | **0.001972448** |

[View the transaction on Solana Devnet](https://explorer.solana.com/tx/4Y391E3fMu82JtKkkUKNhjqwUghwL6TEDDm2RHRJYM4k7XX4vrmQD5QsQQH6dSi8Kfb2RVaa8p9Fw2UQBWCt8h18?cluster=devnet) · [Shop walkthrough](apps/site/content/docs/payments/shop.mdx) · [Price data by CoinGecko](https://www.coingecko.com/?utm_source=kanjo&utm_medium=referral)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="apps/site/public/diagrams/payment-dark.png">
  <img src="apps/site/public/diagrams/payment-light.png" alt="The seller creates a charge, the buyer approves a swap and Kanjo verifies the USDC credit before issuing a receipt" width="100%">
</picture>

### Demo

Run the site locally and open [the recorded checkout](http://localhost:3000/demo). It includes the fee breakdown and a public transaction link. The competition video and public APK are still pending.

## How Coingecko API is used

The API requests full-precision USDC prices in USD, EUR, GBP, CAD, AUD, MYR, NGN and PHP. Each bill records its currency, source time, rate and 15-minute lock. If a fresh rate is unavailable, the wallet can keep the draft. Market history, liquidity, holder changes, tokenized stocks and alert thresholds use server-side market data. Provider keys stay on the server.

[Rates and cache](apps/api/src/market/service.ts) · [Request pricing](apps/api/src/routes/requests.ts) · [Research](apps/api/src/market/research.ts) · [Price data by CoinGecko](https://www.coingecko.com/?utm_source=kanjo&utm_medium=referral) · [GeckoTerminal](https://www.geckoterminal.com/?utm_source=kanjo&utm_medium=referral)

## How Solana Mobile is used

The Android client started from the official Expo Kit Wallet template. It connects through [Mobile Wallet Adapter or Seeker Connect](apps/mobile/src/wallets/platform.android.ts). The user signs in to prove account control and approves a payment separately. The app can scan a QR, open a payment link, display a counter ticket and pin a [native widget](apps/mobile/src/widgets). The iOS build uses its own [wallet links](apps/mobile/src/wallets/deeplink.ts).

## How Solana is used

The server builds transactions for the selected cluster. The [settlement worker](apps/api/src/jobs/payments.ts) reads finalized transactions and [verifies the recipient’s actual token balance change](packages/solana/src/verify.ts). A newly created token account starts at zero. A repeated callback shares the original result. A second transfer is a separate credit to review.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="apps/site/public/diagrams/system-dark.png">
  <img src="apps/site/public/diagrams/system-light.png" alt="Wallet approval, API and PostgreSQL, market and swap providers, Solana and notification workers" width="100%">
</picture>

## Everything Kanjo does

<details>
<summary>Wallet, requests, checkout and shops</summary>

| Surface | Implementation |
|---|---|
| [Guest wallet and test funds](apps/site/content/docs/setup.mdx) | Search, display currency, appearance, a Devnet test wallet with one-tap test money, wallet switching, conditional sign-in options and faucet checks. |
| [Requests and payment](apps/site/content/docs/payments/index.mdx) | Personal requests and charges, sharing, templates, QR, expiry, cancellation, direct USDC, Devnet SOL swaps and Mainnet Jupiter routes. |
| [Counters](apps/site/content/docs/payments/shop.mdx) | Fixed or customer-entered amounts, named orders, tickets, Android NFC presentation, tag reading and Android sticker writing. |
| [Moving funds](apps/site/content/docs/payments/funding.mdx) | Send and Receive, saved recipients, card funding and separate cash-out state. A debit card is a future feature. |
| [Activity](apps/site/content/docs/payments/activity.mdx) | Search, filters, receipts, review of extra credits, refunds, weekly summaries and CSV. |

</details>

<details>
<summary>Markets, investments and notifications</summary>

| Surface | Implementation |
|---|---|
| [Markets](apps/site/content/docs/markets/index.mdx) | Tokens, pools, charts, permissions, concentration, holder history and issuer-aware search. |
| [Stocks](apps/site/content/docs/markets/stocks.mdx) | Buy, sell and swap stock tokens, set price alerts, share baskets and manage collateral and repayments. |
| [Alerts and widgets](apps/site/content/docs/markets/alerts.mdx) | Wallet-specific rules, trigger history, native widget snapshots and waiting-payment Live Activity integration. |

</details>

## Under the hood

<details>
<summary>Money, wallets and reliability</summary>

- [Shared money calculations](packages/domain/src/money.ts) preserve integer base units. [Token-2022 multipliers](packages/solana/src/multiplier.ts) affect the displayed holding.
- [Wallet authentication](apps/api/src/auth/siws.ts) establishes a signed session. A request reference binds the payment to its intended bill.
- [Fee cover](apps/api/src/chain/cover.ts) checks the wallet, request type and remaining budget before a Kora quote. Direct Send and cash-out deposits pay their own costs.
- [Persistent jobs](apps/api/src/jobs) reconcile payments, refunds, trades, basket orders and loans. [Alert workers](apps/api/src/alerts) maintain rule crossings and notification delivery.

</details>

## How Kanjo meets the hackathon

| Track check | Evidence and work still open |
|---|---|
| Native Android and working wallet flow | The Android app signed live Devnet payments through a wallet on the emulator. Physical Seeker verification remains open. |
| CoinGecko at the core | Request conversion, token checks and market alerts. The clients use the [typed API](packages/api-client/src). |
| Meaningful Solana use | [Finalized payments, split credits, duplicates and a refund](.github/devnet.md). |
| Device-specific experience | Camera, QR, wallet handoff and native widgets. NFC and push still need end-to-end checks on physical devices. |
| Public access | The matching API, signed public download, public source, judge walkthrough and final video are pending. |

## Run locally

Use Node 26 and npm 11 at the repository root. The static guide runs without a wallet or provider credentials.

```sh
npm ci
npm run dev -w @kanjo/site
```

Open [the site](http://localhost:3000) or [the guide](http://localhost:3000/docs). For the wallet and payments, create a private PostgreSQL 17 database and copy [the API environment example](apps/api/.env.example) to `apps/api/.env`. In local development set `NODE_ENV=development`.

| Setting | Purpose |
|---|---|
| `DATABASE_URL`, `APP_ORIGIN`, `PORT` | Private database, wallet identity and service port |
| `COINGECKO_PRO_API_KEY`, `JUPITER_API_KEY` | Required market and route services |
| `INTERNAL_STATUS_TOKEN`, `REQUEST_SIGNING_SECRET` | Independent private values for operations and payment references. Set a stable 64-hex-character request secret before creating bills. |
| `HELIUS_API_KEY`, `PRIVY_APP_ID` | Optional RPC and provider discovery |
| `KORA_DEVNET_*`, `KORA_MAINNET_*` | Optional fee cover with separate network budgets |
| `MOONPAY_*`, `CDP_*`, `CARD_PROXY_IP`, `CARD_RETURN_ENABLED` | Card services, callbacks and trusted proxy configuration |
| `APNS_KEY_ID`, `APNS_PRIVATE_KEY`, `APNS_ENVIRONMENT` | iOS Live Activity updates |

```sh
npm run build -w @kanjo/api-client
npm run dev -w @kanjo/api
```

The API migrates the database on startup. In another terminal, start the web app.

```sh
VITE_API_URL=http://localhost:8787 npm run dev -w @kanjo/web
```

### Android installation

The arm64 release is being verified locally. There is no public APK yet. To run a development build, use JDK 17, an Android SDK and a connected development device or emulator. Have Vite running on port 5173 or substitute its actual port.

```sh
cd apps/mobile
adb reverse tcp:8787 tcp:8787
adb reverse tcp:5173 tcp:5173
EXPO_PUBLIC_API_URL=http://localhost:8787 EXPO_PUBLIC_SHARE_ORIGIN=http://localhost:5173 npx expo run:android
```

Use **Devnet** and two separate wallets for [the payment walkthrough](apps/site/content/docs/payments/index.mdx). No wallet app is needed: choose **Try a test wallet** on **Connect**, then **Get 1 test USDC** ([how it works](apps/site/content/docs/setup.mdx#try-it-with-a-test-wallet)). A second browser or a phone gives you the second wallet. See [local setup](apps/site/content/docs/build/local.mdx) for iOS and physical-device networking.

### Code map

| Location | Responsibility |
|---|---|
| [apps/mobile](apps/mobile) | Native Android and iOS, wallets, scanner and widgets |
| [apps/web](apps/web) | Mobile and desktop web client |
| [apps/api](apps/api) | Pricing, requests, settlement, provider integrations and jobs |
| [apps/site](apps/site) | Static website, demo and searchable guides |
| [packages/domain](packages/domain) | Shared rules, money and network identity |
| [packages/solana](packages/solana) | Token quantities and transaction evidence |
| [packages/api-client](packages/api-client) | Client-side queries and typed contracts |
| [packages/tokens](packages/tokens) | Shared design tokens, generated from the design spec |
| [infra/kora](infra/kora) | Isolated fee sponsor configuration |

From the root, run `npm test`, `npm run typecheck` and `npm run lint`. These checks complement a device walk with a real wallet.
