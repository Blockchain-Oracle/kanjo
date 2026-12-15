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
  <a href="https://kanjo.84.46.247.92.sslip.io"><b>Website</b></a> ·
  <a href="https://kanjo.84.46.247.92.sslip.io/docs"><b>Docs</b></a> ·
  <a href=".github/devnet.md"><b>Transaction records</b></a> ·
  <a href="#run-locally"><b>Setup</b></a> ·
  <a href="https://github.com/Blockchain-Oracle/kanjo/releases/download/long-tail-2026/Kanjo-1.0.0-arm64.apk"><b>Download Android APK</b></a> ·
  <a href="#android-installation"><b>Install</b></a> ·
  <a href="apps/mobile/README.md#check-the-wallet-flow-on-android"><b>Test the wallet flow</b></a>
</p>

**Kanjo is a Solana wallet for payments and investing.** Pay with your tokens, get paid in USDC and follow crypto and tokenized stocks in your own currency.

Ask a friend for naira or ring up a customer in dollars. CoinGecko's rate turns the price into an exact USDC amount, the other person pays from their own wallet, and Kanjo writes the receipt once Solana finalizes the payment. Between payments, the same app shows what you hold, charts tokens and stocks, divides a bill between friends and watches prices for you.

Built for **Long Tail · CoinGecko API × Superteam Solana · Seeker Mobile Apps**. [See how it meets the track](#how-kanjo-meets-the-hackathon). Kanjo (勘定) is Japanese for the bill you ask for at the end of a meal.

## At a glance

| | |
|---|---|
| **What it is** | A native Android wallet with a matching [web app](https://app.kanjo.84.46.247.92.sslip.io). An iOS build runs in the simulator. |
| **Who it's for** | People who hold tokens and think in another currency, and the friends and shops they pay. Eight currencies: USD, EUR, GBP, CAD, AUD, MYR, NGN and PHP. |
| **Try it** | Choose **Continue with a test wallet**. It opens with sample stocks, coins and a first payment. [Four things to try](#try-it-in-two-minutes). |
| **Android build** | [Signed arm64 APK and checksum](https://github.com/Blockchain-Oracle/kanjo/releases/tag/long-tail-2026). Sign-in and a payment tested on Android 16 with Fake Wallet through Mobile Wallet Adapter. |
| **CoinGecko's job** | [Sets the USDC amount on every bill](apps/api/src/routes/requests.ts), then values holdings, draws charts, checks tokens and triggers alerts. [Endpoint by endpoint](#how-coingecko-api-is-used). |
| **Who approves** | The wallet's owner, for each payment. The API [builds the transaction](apps/api/src/chain/payment.ts) and never holds the payer's key. |
| **What counts as paid** | The recipient's USDC balance change in a [finalized transaction](packages/solana/src/verify.ts). A wallet saying "sent" is not enough. |
| **Networks** | Mainnet and Devnet each keep their own balances, bills and receipts. **Mainnet uses real assets.** |
| **Proof** | [The APK's own payment, 23 earlier finalized transfers and a refund](.github/devnet.md), each linked to Solana Explorer. |
| **Size** | About 60,000 lines of TypeScript with tests, started on 11 December 2026 from the official Solana Mobile templates. |

**Reviewing with an AI assistant?** Give it this README and [the whole guide as one text file](https://kanjo.84.46.247.92.sslip.io/llms-full.txt). Every claim below links to the code behind it. [Everything Kanjo does](#everything-kanjo-does) and [Under the hood](#under-the-hood) are the full reference, and the [code map](#code-map) says where each part lives.

## The problem

A seller in Lagos prices a phone case at ₦10,000. The customer holds SOL. To take that payment, the seller pastes a wallet address into a chat, looks up a rate and works out how much USDC ₦10,000 comes to. The customer opens a swap app, buys the USDC, copies the amount and address across, and sends it. Then the seller gets a screenshot and searches a block explorer to see whether the money came.

A plain transfer doesn't know which bill it was for. If the price moved on the way, if the customer sent too little, or if they sent it twice, the two of them work it out by hand.

## The wallet in use

In Kanjo the seller types ₦10,000 and shares one link. The customer opens it, sees the amount in both currencies and pays with USDC or another token they hold. Both of them keep the same receipt. Your watchlist, stock charts and next bill all use the currency you picked.

<table>
  <tr>
    <td width="33%"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/crypto-dark.png"><img src=".github/assets/crypto-light.png" alt="Markets with SOL, SKR, JUP and BONK prices in naira"></picture></td>
    <td width="33%"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/stock-dark.png"><img src=".github/assets/stock-light.png" alt="NVDAx from xStocks, with a seven-day price chart and issuer details"></picture></td>
    <td width="33%"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/ask-dark.png"><img src=".github/assets/ask-light.png" alt="Draft request for ₦10,000 awaiting a receiving wallet"></picture></td>
  </tr>
  <tr><td>Follow a token</td><td>Check the issuer and chart</td><td>Request a payment</td></tr>
</table>

Captured in the local web app on 15 December 2026. Prices are historical. The request is a draft. [Price data by CoinGecko](https://www.coingecko.com/?utm_source=kanjo&utm_medium=referral).

## Try it in two minutes

1. Open the [web app](https://app.kanjo.84.46.247.92.sslip.io) or [install the APK](#android-installation) and choose **Continue with a test wallet**. You need no wallet app, account or faucet.
2. On Home, work down **Try Kanjo**.

| Try | What you'll see | Code |
|---|---|---|
| **Pay a test bill** | Kanjo's test café sends you a bill. Review it, approve, and the receipt links to Solana Explorer. | [welcome.ts](apps/api/src/funding/welcome.ts) |
| **Swap NVIDIA for Tesla** | A swap between test stock tokens at CoinGecko's live price, with fees covered. | [desk.ts](apps/api/src/chain/desk.ts) |
| **Ask for money** | Create a small bill, such as US$1, and let the test payer settle it. It pays up to 2 test USDC, three times a day. | [welcome.ts](apps/api/src/funding/welcome.ts) |
| **Split a bill** | Divide an amount between up to ten people. Each friend gets their own link. | [split.ts](packages/domain/src/split.ts) |

Test assets have no cash value, and a test wallet never works on Mainnet. The sample funds come from a server wallet with daily limits, so they can run out. This path skips the external wallet. **To check Mobile Wallet Adapter signing**, follow the [Android walkthrough](apps/mobile/README.md#check-the-wallet-flow-on-android).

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

## Demo

On December 15, 2026 at 22:33:12 UTC the [Long Tail APK](https://github.com/Blockchain-Oracle/kanjo/releases/tag/long-tail-2026) paid a US$0.01 request using the hosted API. On an Android 16 emulator, Fake Wallet handled sign-in and a separate Mobile Wallet Adapter transaction. [Solana Devnet finalized the transfer](https://explorer.solana.com/tx/5VEaJnyw2iR75vxtEtnKsgMrhxo53gKpfkErpP9BfWT1GxT4yW1CyGiiwyUqBzjrRURuPxmgTjQRZp3a6QzKRBpx?cluster=devnet). The Android payer and the web recipient show the same **0.010005 test USDC** and **0.00001 SOL** network fee. Both wallets were created for testing. No real funds moved.

The [payment records](.github/devnet.md) link to the finalized transactions. For a breakdown of the buyer’s costs and the shop’s receipt, open [the recorded checkout](https://kanjo.84.46.247.92.sslip.io/demo). The December 12 payment used a local API and Solana Devnet. Signing in to the wallet is a separate step from authorizing a payment.

## How Coingecko API is used

CoinGecko decides the number on every bill. When a seller types ₦10,000, the API reads the full-precision USDC price in that currency, rounds the USDC amount up once and holds it for 15 minutes. Each bill saves its currency, rate and source time, so anyone can redo the sum. If the rate is more than five minutes old, Kanjo [won't create the bill](packages/domain/src/constants.ts) and keeps the draft.

| CoinGecko data | What it does in Kanjo | Code |
|---|---|---|
| `/simple/price` | USDC rate behind every bill, and prices for holdings and Devnet swaps | [service.ts](apps/api/src/market/service.ts) |
| `/exchange_rates` | Values in the eight display currencies | [service.ts](apps/api/src/market/service.ts) |
| WebSocket `CGSimplePrice` | One live price stream, shared by every open app | [live.ts](apps/api/src/market/live.ts) |
| `/coins/markets`, `/search`, `/search/pools` | Markets, the watchlist, and search across coins, pools and stocks | [service.ts](apps/api/src/market/service.ts) |
| `/rwas/{id}` | Tokenized stocks and funds, with each issuer's token side by side | [service.ts](apps/api/src/market/service.ts) · [research.ts](apps/api/src/market/research.ts) |
| `/coins/{id}/market_chart`, token `ohlcv` | Price charts and a basket's hypothetical past return | [service.ts](apps/api/src/market/service.ts) · [research.ts](apps/api/src/market/research.ts) |
| Token `info`, `top_holders`, `holders_chart`, `trades` | The token check: mint and freeze authority, concentration, holder trend, large trades | [service.ts](apps/api/src/market/service.ts) · [research.ts](apps/api/src/market/research.ts) |
| Pool data | Liquidity behind a token, and the liquidity alert | [service.ts](apps/api/src/market/service.ts) |
| Wallet trades and profit | Portfolio performance and past Mainnet swaps | [service.ts](apps/api/src/market/service.ts) · [history.ts](apps/api/src/market/history.ts) |
| `/coins/{id}/market_chart/range` | What a payment was worth on the day, in Activity and the CSV export | [history.ts](apps/api/src/market/history.ts) |

Phones and browsers never call CoinGecko's API. Kanjo's server holds the key, [caches each answer](apps/api/src/market/cache.ts) and [slows down before the monthly allowance runs out](apps/api/src/market/budget.ts). Old prices stay labelled with their age.

[Price data by CoinGecko](https://www.coingecko.com/?utm_source=kanjo&utm_medium=referral) · [On-chain data by GeckoTerminal](https://www.geckoterminal.com/?utm_source=kanjo&utm_medium=referral)

## How Solana Mobile is used

The Android app started from the official [Expo Kit Wallet template](apps/mobile/NOTICE). The notice records the Solana Mobile CLI command and template revision.

| Phone feature | What it does | Code |
|---|---|---|
| **Mobile Wallet Adapter** | Connects a wallet app on the phone. Signing in and approving a payment are separate steps. | [platform.android.ts](apps/mobile/src/wallets/platform.android.ts) |
| **Seeker Connect** | Offers Seed Vault on certified Seeker devices. | [platform.android.ts](apps/mobile/src/wallets/platform.android.ts) |
| **Seeker Genesis Token** | Read from the wallet. Holders can have network fees covered on eligible payments. | [seeker.tsx](apps/mobile/src/app/seeker.tsx) · [cover.ts](packages/domain/src/cover.ts) |
| **Camera** | Scans a Kanjo bill, a Solana Pay code, a token or an address. It also reads a saved image. | [scan.tsx](apps/mobile/src/app/scan.tsx) · [scan.ts](packages/domain/src/scan.ts) |
| **Tap to pay** | The seller's phone presents a live bill over NFC. Tapping opens the bill and never approves it. | [nfc-presenter](apps/mobile/modules/nfc-presenter) |
| **Counter stickers** | Writes a shop's link to an NFC sticker, reads it back, and can lock it. | [tap.ts](apps/mobile/src/lib/tap.ts) |
| **Home screen widgets** | Portfolio in two sizes, and a pinned price that opens its market. | [widgets](apps/mobile/src/widgets) |
| **Notifications** | Payments, price and loan alerts, and a weekly summary. | [push.ts](apps/api/src/alerts/push.ts) |

iOS connects through [wallet links](apps/mobile/src/wallets/deeplink.ts) to Phantom, Solflare or Backpack.

## How Solana is used

The API builds a transaction for the selected network, and the owner's wallet signs it. A [settlement worker](apps/api/src/jobs/payments.ts) then reads the finalized transaction and [checks how much USDC the recipient gained](packages/solana/src/verify.ts). A new token account starts at zero. A repeated callback returns the original result. A second transfer goes to review as a separate credit.

| On Solana | What Kanjo does with it | Code |
|---|---|---|
| Sign In With Solana | Proves who owns a wallet, with a nonce that works once | [siws.ts](apps/api/src/auth/siws.ts) |
| USDC and request references | Ties a transfer to its bill | [payment.ts](apps/api/src/chain/payment.ts) |
| Solana Pay | Reads Solana Pay codes, and lets a compatible wallet pay a Kanjo bill | [payments.ts](apps/api/src/routes/payments.ts) |
| Jupiter | Mainnet swaps, paying a bill with another token, and baskets | [jupiter-payment.ts](apps/api/src/chain/jupiter-payment.ts) · [trade.ts](apps/api/src/chain/trade.ts) · [basket.ts](apps/api/src/chain/basket.ts) |
| Raydium | Pays a Devnet bill in SOL while the seller receives USDC | [raydium.ts](apps/api/src/chain/raydium.ts) |
| Jupiter Lend | Reads loan terms and prepares borrowing against a stock token | [loan.ts](apps/api/src/chain/loan.ts) · [loan-operate.ts](apps/api/src/chain/loan-operate.ts) |
| Token-2022 | Applies a stock token's multiplier, so a split or dividend shows the right quantity | [multiplier.ts](packages/solana/src/multiplier.ts) |
| Kora | Pays network fees and account setup for eligible bills | [cover.ts](apps/api/src/chain/cover.ts) |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="apps/site/public/diagrams/system-dark.png">
  <img src="apps/site/public/diagrams/system-light.png" alt="Wallet approval, API and PostgreSQL, market and swap providers, Solana and notification workers" width="100%">
</picture>

## Everything Kanjo does

<details>
<summary><b>Getting paid</b>: bills for friends, charges for customers, split bills and shop counters</summary>

| Surface | What you can do |
|---|---|
| [Ask a friend](apps/site/content/docs/payments/index.mdx) | Enter an amount in any of the eight currencies, add a note, then share a link or QR. The USDC amount holds for 15 minutes. Renew an expired bill, cancel it, or reuse an old one as a template. |
| [Split a bill](apps/mobile/src/ui/split.tsx) | Share one amount between up to ten people, you included. Each friend gets an ordinary bill with its own link and receipt. Names stay on your device. |
| [One-off charge](apps/mobile/src/app/charge.tsx) | Ring up a single sale without setting up a shop. |
| [Shop counter](apps/site/content/docs/payments/shop.mdx) | One printed QR for a till, with a fixed price or an amount the customer types. Ring up named orders, and the customer picks their ticket. Mark it handed over once the payment verifies. Pause the counter when you close. |
| [Tap](apps/mobile/src/ui/tap.tsx) | Present a live bill from an Android phone, or write the counter's link to an NFC sticker. |

</details>

<details>
<summary><b>Paying and moving money</b>: bills, sending, test funds and cards</summary>

| Surface | What you can do |
|---|---|
| [Pay](apps/mobile/src/app/scan.tsx) | Scan, paste a link, choose a QR image or read a tag. Kanjo says what the code is before you act, including the wrong network. |
| [Pay with another token](packages/api-client/src/swap-payment.ts) | Spend a token you hold while the seller receives exact USDC. The review shows the most you can spend, the network fee and any account deposit. |
| [Send and receive](apps/site/content/docs/payments/funding.mdx) | Send USDC to an address or a saved recipient. Kanjo tells a wallet from a token mint and checks whether the recipient needs a new account. |
| [Test funds](apps/site/content/docs/setup.mdx) | One-tap test money for a test wallet. Your own wallet can use the Devnet faucet. |
| [Card top-up and cash-out](apps/site/content/docs/payments/funding.mdx) | MoonPay's test mode on Devnet and Coinbase on Mainnet. Kanjo tracks the order, the arrival in your wallet and the payout separately. |

</details>

<details>
<summary><b>Markets and investing</b>: tokens, stocks, swaps, baskets and loans</summary>

| Surface | What you can do |
|---|---|
| [Markets and search](apps/site/content/docs/markets/index.mdx) | Crypto, stocks and funds with live prices in your currency. Search by name, ticker or mint. |
| [Token check](apps/mobile/src/ui/token-check.tsx) | See who can mint more or freeze accounts, how much the top ten hold, how holders changed, and recent large trades. A missing reading says so. |
| [Stock tokens](apps/site/content/docs/markets/stocks.mdx) | Compare issuers of the same company's token, then check the exact mint and its multiplier. |
| [Swap](apps/mobile/src/app/trade.tsx) | Enter what you pay or the least you want to receive. Devnet swaps settle at the test desk. Mainnet swaps route through Jupiter. |
| [Baskets](apps/mobile/src/app/basket.tsx) | Weight up to five xStocks, preview a hypothetical past return, save it privately or share a link. Buy, sell or rebalance on Mainnet. |
| [Loans](apps/mobile/src/app/loan.tsx) | Read terms for borrowing USDC against a stock token. Borrow more, repay, add or withdraw collateral, and see how each step changes loan health. |

</details>

<details>
<summary><b>Keeping track</b>: portfolio, activity, refunds, alerts and widgets</summary>

| Surface | What you can do |
|---|---|
| [Home and portfolio](apps/mobile/src/app/portfolio.tsx) | Holdings on the chosen network, their value and performance, and anything waiting for you. Hide balances everywhere with one switch. |
| [Activity](apps/site/content/docs/payments/activity.mdx) | Search and filter payments, reopen or share a receipt, see the last seven days, or export a CSV with rates, fees and signatures. |
| [Extra payments and refunds](apps/api/src/chain/refunds.ts) | Kanjo separates a short, excess or second payment from the sale. You can review and sign a refund to the original payer, once per credit. |
| [Alerts](apps/site/content/docs/markets/alerts.mdx) | Watch a price, pool liquidity, the top ten holders' share or loan health. Each alert keeps the reading that crossed your line. |
| [Widgets](apps/mobile/src/app/widget.tsx) | Portfolio and pinned price on the home screen. On iPhone, follow a waiting bill as a Live Activity. |
| [Wallets and settings](apps/mobile/src/ui/preferences.tsx) | Several wallets, network, currency and theme. Sign in with Google to create or recover a wallet where it's offered. |

</details>

## Under the hood

<details>
<summary><b>The amount is exact</b>: whole numbers from the bill to the chain</summary>

- [Money is calculated in integer base units](packages/domain/src/money.ts) and rounded up once. [The tests](packages/domain/src/money.test.ts) cover all eight currencies.
- [A stock token's multiplier](packages/solana/src/multiplier.ts) is an exact decimal read from the mint. If it can't be read, the holding is unknown. Kanjo never assumes it is 1.

</details>

<details>
<summary><b>A bill is paid once</b>: enforced by the database, not only the app</summary>

- [PostgreSQL allows one unresolved payment attempt per bill](apps/api/src/db/schema.ts), through the `one_live_attempt` index. A transaction signature counts once, and each extra credit can be refunded once.
- [Verification reads balances](packages/solana/src/verify.ts), so a direct transfer, a swap and another wallet's payment are all checked the same way. [The tests](packages/solana/src) run on recorded Mainnet and Devnet transactions.
- If the app closes after you approve, the [background jobs](apps/api/src/jobs) finish checking the same attempt. They also reconcile refunds, trades, basket orders and loans.

</details>

<details>
<summary><b>The wallet stays in charge</b>: sessions, approvals and limits</summary>

- [Sign-in](apps/api/src/auth/siws.ts) checks the signed message against the copy the server issued. The nonce is used up in the same database transaction that creates the session.
- [Fee cover](apps/api/src/chain/cover.ts) checks the wallet, the kind of bill, 20 uses a day and a separate budget for each network before Kora signs. The sender pays the costs of a direct Send or a cash-out deposit.
- [Kora runs with its own rules](infra/kora) for each network.

</details>

<details>
<summary><b>Live updates and alerts</b>: one connection, many screens</summary>

- [One WebSocket hub](apps/api/src/realtime/hub.ts) sends price and bill updates. Private order updates need the owner's session.
- A change and its notice are [saved together](apps/api/src/jobs/outbox.ts), so a failed change announces nothing and a saved one isn't lost.
- [The alert engine](apps/api/src/alerts/engine.ts) records the reading at the crossing. A repeating alert waits for the value to come back before it can trigger again.

</details>

## How Kanjo meets the hackathon

Built for the **Seeker Mobile Apps** track. The quotes come from the [track listing](https://superteam.fun/earn/listing/long-tail-seeker-mobile-apps-with-coingecko-data).

| The track asks for | In Kanjo | Check it |
|---|---|---|
| "Start from an official template." | Created with the Solana Mobile CLI from `expo-kit-wallet` | [NOTICE](apps/mobile/NOTICE) |
| "Native Android app." | Expo and React Native, with native camera, NFC and widgets | [apps/mobile](apps/mobile) |
| "The app must connect and sign through Mobile Wallet Adapter or Seeker Connect." | Signed in and paid through Mobile Wallet Adapter from the released APK | [Finalized payment](https://explorer.solana.com/tx/5VEaJnyw2iR75vxtEtnKsgMrhxo53gKpfkErpP9BfWT1GxT4yW1CyGiiwyUqBzjrRURuPxmgTjQRZp3a6QzKRBpx?cluster=devnet) |
| "Coingecko API at the core." | No bill without a fresh CoinGecko rate | [requests.ts](apps/api/src/routes/requests.ts) |
| "Keep your API key out of the APK." | The server makes every CoinGecko call | [coingecko.ts](apps/api/src/market/coingecko.ts) |
| "The app works against devnet or mainnet." | The APK uses the hosted API, with no local setup | [Install](#android-installation) |

| Judges look for | Where to see it |
|---|---|
| "Usefulness: a real problem for a specific user." | Create a bill in naira and open its link as the payer. [The problem](#the-problem) |
| "Coingecko data at work: the data drives the product, and it's used well." | [Endpoint by endpoint](#how-coingecko-api-is-used), and [a real bill you can recalculate](apps/site/content/docs/build/data.mdx) |
| "Execution: it works end to end." | [Try it in two minutes](#try-it-in-two-minutes), then [sign with your own wallet app](apps/mobile/README.md#check-the-wallet-flow-on-android) |
| "Solana integration: meaningful use of Solana through Mobile Wallet Adapter or Seeker Connect" | [Finalized payments, split credits, duplicates and a refund](.github/devnet.md) |
| "does it only make sense on a phone" | Scan, tap, wallet handoff and widgets. [Phone features](#how-solana-mobile-is-used) |

## Proof

- **The released APK.** It paid a US$0.01 request on 15 December 2026, and both receipts match the [finalized transaction](https://explorer.solana.com/tx/5VEaJnyw2iR75vxtEtnKsgMrhxo53gKpfkErpP9BfWT1GxT4yW1CyGiiwyUqBzjrRURuPxmgTjQRZp3a6QzKRBpx?cluster=devnet).
- **The development run.** [23 finalized transfers, 19 receipts and one separate refund](.github/devnet.md) on 12 December, with every signature listed.
- **Tests.** `npm test` runs 75 tests: 39 for [money and shared rules](packages/domain), 30 for [transaction checks](packages/solana) and 6 for [the API](apps/api).
- **CI.** [Every push to main](.github/workflows/ci.yml) type-checks, lints, tests, builds the API, web app and site, and bundles the app for Android and iOS.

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
| [apps/mobile](apps/mobile) | Native Android and iOS, wallets, scanner, NFC and widgets |
| [apps/web](apps/web) | Mobile and desktop web client |
| [apps/api](apps/api) | Pricing, requests, settlement, provider integrations and jobs |
| [apps/site](apps/site) | Static website, demo and searchable guides |
| [packages/domain](packages/domain) | Shared rules, money and network identity |
| [packages/solana](packages/solana) | Token quantities and transaction evidence |
| [packages/api-client](packages/api-client) | Client-side queries and typed contracts |
| [packages/tokens](packages/tokens) | Shared colours, type, icons and flags |
| [infra/kora](infra/kora) | Isolated fee sponsor configuration |
| [scripts](scripts) | Android preview builds for a connected phone |
| [.github](.github) | CI, release builds, diagrams and payment records |

**Read these first:** [requests.ts](apps/api/src/routes/requests.ts) prices a bill, [payment.ts](apps/api/src/chain/payment.ts) builds the transaction, [verify.ts](packages/solana/src/verify.ts) decides what counts as paid, [service.ts](apps/api/src/market/service.ts) reads CoinGecko, and [platform.android.ts](apps/mobile/src/wallets/platform.android.ts) talks to the wallet.

From the root, run `npm test`, `npm run typecheck` and `npm run lint`. These checks complement a device walk with a real wallet.

## Honest limits

- The Android wallet flow was tested on an emulator with Fake Wallet. A physical Seeker, NFC between two phones, and push delivery still need a device check.
- Mainnet swaps, basket orders and loans were checked with unsigned simulations. No real money moved.
- Card purchases and payouts have working provider setup and quotes. A completed purchase and a completed payout are still unproven.
- The iOS build runs in the simulator. It isn't available to install on an iPhone.
- The Kanjo debit card is planned and can't be ordered.

[Third-party notices](THIRD_PARTY_NOTICES.md) list the template, flag, icon and font licenses.
