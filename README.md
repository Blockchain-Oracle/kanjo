<p align="center">
  <a href="https://kanjo.84.46.247.92.sslip.io">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.png">
      <img src=".github/assets/banner-light.png" alt="Kanjo, a Solana wallet for payments and investing. Crypto markets, NVDAx chart and a naira payment request." width="100%">
    </picture>
  </a>
</p>

<h1 align="center">Kanjo · 勘定</h1>
<p align="center">
  <a href="https://app.kanjo.84.46.247.92.sslip.io"><b>Open web app</b></a> ·
  <a href="apps/site/content/docs/index.mdx"><b>Docs</b></a> ·
  <a href=".github/devnet.md"><b>Transaction records</b></a> ·
  <a href="#run-locally"><b>Setup</b></a> ·
  <a href="https://github.com/Blockchain-Oracle/kanjo/releases/download/long-tail-2026/Kanjo-1.0.0-arm64.apk"><b>Download Android APK</b></a> ·
  <a href="#android-installation"><b>Install</b></a> ·
  <a href="apps/mobile/README.md#check-the-wallet-flow-on-android"><b>Test the wallet flow</b></a>
</p>

**Kanjo is a Solana wallet for payments and investing.** Pay with your tokens, get paid in USDC and follow crypto and tokenized stocks in your own currency.

Built for **Long Tail · CoinGecko API × Superteam Solana · Seeker Mobile Apps**.

## The wallet in use

If you think in naira, checking a price in dollars means doing the conversion yourself. Choose naira in Kanjo and your watchlist, stock token charts and next payment request use it. You can switch between eight display currencies.

<table>
  <tr>
    <td width="33%"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/crypto-dark.png"><img src=".github/assets/crypto-light.png" alt="Markets with SOL, SKR, JUP and BONK prices in naira"></picture></td>
    <td width="33%"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/stock-dark.png"><img src=".github/assets/stock-light.png" alt="NVDAx from xStocks, with a seven-day price chart and issuer details"></picture></td>
    <td width="33%"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/ask-dark.png"><img src=".github/assets/ask-light.png" alt="Draft request for ₦10,000 awaiting a receiving wallet"></picture></td>
  </tr>
  <tr><td>Follow a token</td><td>Check the issuer and chart</td><td>Request a payment</td></tr>
</table>

Captured in the local web app on 15 December 2026. Prices are historical. The request is a draft. [Price data by CoinGecko](https://www.coingecko.com/?utm_source=kanjo&utm_medium=referral).

## At a glance

| | What you can check |
|---|---|
| Android build | [Signed arm64 APK and checksum](https://github.com/Blockchain-Oracle/kanjo/releases/tag/long-tail-2026). Sign-in and a payment tested on Android 16 with Fake Wallet through Mobile Wallet Adapter. |
| Native clients | Expo and React Native on Android and iOS. Android handles Mobile Wallet Adapter and Seeker Connect. |
| Networks | Each network keeps its own balances, requests and receipts. Mainnet uses real assets. See [setup](apps/site/content/docs/setup.mdx) to practice safely. |
| Local evidence | [Inspect 23 finalized transfers, 19 receipts and one separate refund from the development run](.github/devnet.md). |
| Verification limits | Mainnet trades, basket orders and loans have unsigned simulations. Physical NFC, Seeker, push, wallet recovery, card purchases and payouts still require device or provider checks. |

**For automated review**, build the site to read [the guide](apps/site/content/docs) as `apps/site/out/llms-full.txt`. The index is `apps/site/out/llms.txt`. Every page also exports as Markdown.

## Paying with a different token

A shop wants USDC. Its customer wants to spend SOL. Kanjo uses the CoinGecko rate to fix the USDC amount when the shop creates the request. The customer sees a separate, shorter-lived quote for the swap. Kanjo issues the receipt after verifying the recipient’s finalized USDC credit.

### A one-cent shop charge on December 12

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

On December 15, 2026 at 22:33:12 UTC the [Long Tail APK](https://github.com/Blockchain-Oracle/kanjo/releases/tag/long-tail-2026) paid a US$0.01 request using the hosted API. On an Android 16 emulator, Fake Wallet handled sign-in and a separate Mobile Wallet Adapter transaction. [Solana Devnet finalized the transfer](https://explorer.solana.com/tx/5VEaJnyw2iR75vxtEtnKsgMrhxo53gKpfkErpP9BfWT1GxT4yW1CyGiiwyUqBzjrRURuPxmgTjQRZp3a6QzKRBpx?cluster=devnet). The Android payer and the web recipient show the same **0.010005 test USDC** and **0.00001 SOL** network fee. Both wallets were created for testing. No real funds moved.

The [payment records](.github/devnet.md) link to the finalized transactions. For a breakdown of the buyer’s costs and the shop’s receipt, run the site locally and open [the recorded checkout](http://localhost:3000/demo). The December 12 payment used a local API and Solana Devnet. Signing in to the wallet is a separate step from authorizing a payment.

## How Coingecko API is used

The API requests full-precision USDC prices in USD, EUR, GBP, CAD, AUD, MYR, NGN and PHP. Each bill records its currency, source time, rate and 15-minute lock. If a fresh rate is unavailable, the wallet can keep the draft. Market history, liquidity, holder changes, tokenized stocks and alert thresholds use server-side market data. Provider keys stay on the server.

[Rates and cache](apps/api/src/market/service.ts) · [Request pricing](apps/api/src/routes/requests.ts) · [Research](apps/api/src/market/research.ts) · [Price data by CoinGecko](https://www.coingecko.com/?utm_source=kanjo&utm_medium=referral) · [GeckoTerminal](https://www.geckoterminal.com/?utm_source=kanjo&utm_medium=referral)

## How Solana Mobile is used

The Android client started from the official [Expo Kit Wallet template](apps/mobile/NOTICE). The notice records the Solana Mobile CLI command and template revision. Kanjo connects through [Mobile Wallet Adapter or Seeker Connect](apps/mobile/src/wallets/platform.android.ts). The user signs in to prove account control and approves a payment separately. The app can scan a QR, open a payment link, display a counter ticket and pin a [native widget](apps/mobile/src/widgets). The iOS build uses its own [wallet links](apps/mobile/src/wallets/deeplink.ts).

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
| [Guest wallet and test funds](apps/site/content/docs/setup.mdx) | Search, display currency, appearance, a one-tap test wallet that opens with stocks, money and activity, wallet switching, conditional sign-in options and faucet checks. |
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
| Public access | [Install Kanjo](#android-installation) and follow the [Android walkthrough](apps/mobile/README.md#check-the-wallet-flow-on-android) with a compatible wallet app. |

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
| `INTERNAL_STATUS_TOKEN`, `REQUEST_SIGNING_SECRET` | Use an operations token of at least 32 characters and a separate, stable 64-hex-character request secret before creating bills. |
| `DEVNET_DESK_KEY`, `DEVNET_RPC_URL` | Optional server-only test desk and RPC override. The [desk](apps/api/src/chain/desk.ts) needs test funds for welcome payments, test stock tokens and swaps. Without it, faucet limits apply. |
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
curl -fsS http://localhost:8787/health
VITE_API_URL=http://localhost:8787 VITE_KANJO_SITE_URL=http://localhost:3000 npm run dev -w @kanjo/web
```

### Android installation

[Download Kanjo 1.0.0 for Android](https://github.com/Blockchain-Oracle/kanjo/releases/download/long-tail-2026/Kanjo-1.0.0-arm64.apk) · [Release notes and SHA256SUMS](https://github.com/Blockchain-Oracle/kanjo/releases/tag/long-tail-2026)

Open the APK on an arm64 Android phone or install it on an arm64 emulator with `adb install Kanjo-1.0.0-arm64.apk`. This build uses the hosted API. It runs without a development server or USB forwarding.

**Mainnet uses real assets.** For a test, choose **Connect wallet**, close the drawer and switch Home to **Devnet** before connecting. Choose **Connect wallet → Choose a wallet app**, then select a compatible wallet or Fake Wallet on the emulator. Check the network and origin before signing. Follow the [Android guide](apps/mobile/README.md#check-the-wallet-flow-on-android) to try a separate payment. Test funding depends on the availability of the faucets.

SHA-256 · `d23693a709c2029d4dedb04fe3a56ac3525835e9b0ab89097ad4144b6c35d1e0`

#### Development build

Use JDK 17, the Android SDK and a connected arm64 device or emulator. Start the local services above. Substitute the actual Vite port if it differs from 5173.

```sh
cd apps/mobile
adb reverse tcp:8787 tcp:8787
adb reverse tcp:5173 tcp:5173
adb reverse tcp:3000 tcp:3000
EXPO_PUBLIC_API_URL=http://localhost:8787 \
EXPO_PUBLIC_SHARE_ORIGIN=http://localhost:5173 \
EXPO_PUBLIC_KANJO_SITE_URL=http://localhost:3000 \
npx expo run:android
```

**To check wallet signing**, follow the [Android walkthrough](apps/mobile/README.md#check-the-wallet-flow-on-android). Use a separate [web wallet](apps/web/README.md) to create a bill and a compatible Android wallet or Fake Wallet on an emulator to approve it. **Mainnet uses real assets.** Select **Devnet** before connecting the paying wallet for this test.

For a quick preview, choose [Continue with a test wallet](apps/site/content/docs/setup.mdx#try-it-with-a-test-wallet). This path skips the external wallet handoff. See the [mobile](apps/mobile/.env.example) and [web](apps/web/.env.example) settings and [local setup](apps/site/content/docs/build/local.mdx) for iOS and physical-device networking.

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
