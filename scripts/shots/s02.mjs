/**
 * S02's web states for scripts/capture.mjs. Wallets are real public addresses read through our own
 * API: the board's Devnet payer (0.02 SOL, 1 USDC), an empty Devnet address (public key only), a
 * Mainnet treasury that received its tokens by transfer (no trades for PnL), and a Mainnet trader
 * CoinGecko has partial PnL for (722 of 751 traded tokens counted, 12 Dec).
 */
const PAYER = "EDFwu8tk2PDagfh6tPSURuwAdNbq6z4V1GKv2oMwQuTp";
const EMPTY = "8C4xmPwzXr2CGa2uuMWxSkp8JDEdrLm4Gj7zQZ4ncAsX";
const RECIPIENT = "Em87gMXGEWsaZ9kxM66cTUDW2WcbKWeBf9EN6Fz6eqAg";
const TREASURY = "4HQy82s9CHTv1GsYKnANHMiHfhcqesYkK6sB3RDSYyqw";
const TRADER = "9c5oYzDhWagxmmK4YnsrgkkhqUg2omQUYb1vh94oCE3e";
// A Devnet address holding 0.001 SOL, under the 0.0021 SOL a first payment can need (Test funds "short", 12 Dec).
const SHORT = "9bmHmbXk2viRTUJ5WLjCehAzBARjewZPrgW1tbAN7GZt";

const wallet = (address, cluster = "devnet", name = "Phantom") => ({
  address,
  via: "wallet-standard",
  name,
  cluster,
  addedAt: 1797000000000,
});
const on = (address, cluster = "devnet", extra = {}) => ({
  cluster,
  active: address,
  wallets: [wallet(address, cluster)],
  ...extra,
});
const click = (text) => ({
  js: `[...document.querySelectorAll('button, a')].find((el) => el.offsetParent && el.textContent.includes(${JSON.stringify(text)}))?.click()`,
});

export default {
  origin: process.env.CAPTURE_ORIGIN ?? "http://localhost:5173",
  // US dollars, as the board comparison is captured in (scripts/shots/board-s02.mjs).
  prefs: { currency: "USD" },
  shots: [
    { name: "welcome-devnet", path: "/welcome", prefs: { welcomed: false } },
    {
      name: "welcome-mainnet",
      path: "/welcome",
      prefs: { welcomed: false },
      actions: [click("Solana\u00a0Mainnet")],
    },
    { name: "home-guest-devnet", path: "/" },
    { name: "home-guest-mainnet", path: "/", prefs: { cluster: "mainnet" } },
    { name: "home-devnet", path: "/", prefs: on(PAYER) },
    {
      name: "home-devnet-hidden",
      path: "/",
      prefs: on(PAYER, "devnet", { hidden: true }),
    },
    { name: "home-devnet-empty", path: "/", prefs: on(EMPTY) },
    {
      name: "home-loading",
      path: "/",
      prefs: on(PAYER),
      hold: ["/holdings"],
      busyOk: true,
      settle: 1500,
    },
    {
      name: "home-error",
      path: "/",
      prefs: on(PAYER),
      block: ["*/v1/wallets/*"],
      settle: 9000,
    },
    { name: "home-offline", path: "/", prefs: on(PAYER), offline: true },
    {
      name: "home-mainnet-treasury",
      path: "/",
      prefs: on(TREASURY, "mainnet"),
    },
    {
      name: "home-mainnet-trader",
      path: "/",
      prefs: on(TRADER, "mainnet"),
      settle: 6000,
    },
    {
      name: "wallets-sheet",
      viewportOnly: true,
      path: "/?sheet=wallets",
      prefs: {
        cluster: "devnet",
        active: PAYER,
        wallets: [wallet(PAYER), wallet(EMPTY, "devnet", "Solflare")],
      },
    },
    {
      name: "more-sheet",
      viewportOnly: true,
      path: "/?sheet=more",
      prefs: on(PAYER),
    },
    { name: "connect-choose", path: "/connect" },
    {
      name: "connect-connecting",
      viewportOnly: true,
      path: "/connect",
      // On desktop the phone QR arrives once Solana Mobile's relay answers.
      actions: [{ js: "0", wait: 1500 }, { ...click("Wallet on"), wait: 3000 }],
      settle: 200,
      busyOk: true,
    },
    {
      name: "connect-rejected",
      path: "/connect",
      // The phone wallet registers just after first paint, so the first click waits for it.
      actions: [{ js: "0", wait: 1500 }, { ...click("Wallet on"), wait: 3000 }, click("Cancel")],
      settle: 800,
    },
    { name: "connect-create", path: "/connect?step=create", settle: 4000 },
    {
      // Headless Chrome has no wallet extensions: the plain message with the other ways (check 22).
      name: "connect-no-browser-wallet",
      path: "/connect",
      actions: [{ js: "0", wait: 1500 }, click("Browser wallet")],
      settle: 400,
    },
    { name: "test-funds-start", path: "/test-funds", prefs: on(EMPTY) },
    {
      name: "test-funds-checking",
      path: "/test-funds",
      prefs: on(EMPTY),
      hold: ["/holdings"],
      busyOk: true,
      settle: 300,
    },
    { name: "test-funds-done", path: "/test-funds", prefs: on(PAYER) },
    // SOL here but short of a payment's fee and rent: step 1 stays open and says how much is needed.
    { name: "test-funds-short", path: "/test-funds", prefs: on(SHORT) },
    // Test funds opened on Mainnet: switch to Devnet first, or stay (no wallet prompt yet).
    { name: "test-funds-mainnet", path: "/test-funds", prefs: on(PAYER, "mainnet") },
    { name: "add-devnet", path: "/add", prefs: on(PAYER) },
    { name: "add-mainnet", path: "/add", prefs: on(TREASURY, "mainnet") },
    { name: "portfolio-devnet", path: "/portfolio", prefs: on(PAYER) },
    {
      name: "portfolio-hidden",
      path: "/portfolio",
      prefs: on(PAYER, "devnet", { hidden: true }),
    },
    {
      name: "portfolio-mainnet",
      path: "/portfolio",
      prefs: on(TRADER, "mainnet"),
      settle: 6000,
    },
    {
      name: "portfolio-mainnet-hidden",
      path: "/portfolio",
      prefs: on(TRADER, "mainnet", { hidden: true }),
      settle: 6000,
    },
    {
      name: "portfolio-loading",
      path: "/portfolio",
      prefs: on(PAYER),
      hold: ["/holdings"],
      busyOk: true,
      settle: 1500,
    },
    {
      name: "portfolio-error",
      path: "/portfolio",
      prefs: on(PAYER),
      block: ["*/v1/wallets/*"],
      settle: 9000,
    },
    { name: "you", path: "/you", prefs: on(PAYER) },
    { name: "you-guest", path: "/you" },
    {
      name: "you-network",
      viewportOnly: true,
      path: "/you?sheet=network",
      prefs: on(PAYER),
    },
    {
      name: "you-currency",
      viewportOnly: true,
      path: "/you?sheet=currency",
      prefs: on(PAYER),
    },
    {
      // The board lists three wallets on this device: the payer, the recipient and an empty one.
      name: "you-wallets",
      viewportOnly: true,
      path: "/you?sheet=wallets",
      prefs: {
        cluster: "devnet",
        active: PAYER,
        wallets: [
          wallet(PAYER),
          wallet(RECIPIENT, "devnet", "Solflare"),
          wallet(EMPTY, "devnet", "Backpack"),
        ],
      },
    },
    {
      name: "you-theme",
      viewportOnly: true,
      path: "/you?sheet=theme",
      prefs: on(PAYER),
    },
    { name: "later-explore", path: "/explore", prefs: on(PAYER) },
  ],
};
