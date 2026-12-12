/**
 * The approved board's S02 screens (preview/app, port 4174) for side-by-side comparison with the
 * build: the same names as scripts/shots/s02.mjs, rendered by the board's one-screen page.
 */
const board =
  (s, st, extra = "") =>
  ({ theme }) =>
    `/app.html?p=web&s=${s}${st ? `&st=${st}` : ""}&t=${theme}&cur=usd&motion=reduce${extra}`;

export default {
  origin: "http://localhost:4174",
  shots: [
    { name: "welcome-devnet", path: board("welcome", "devnet") },
    { name: "welcome-mainnet", path: board("welcome", "mainnet") },
    { name: "home-guest-devnet", path: board("home", "guest") },
    {
      name: "home-guest-mainnet",
      path: board("home", "guest", "&net=mainnet"),
    },
    { name: "home-devnet", path: board("home", "connected") },
    { name: "home-devnet-hidden", path: board("home", "hidden") },
    { name: "home-devnet-empty", path: board("home", "empty") },
    { name: "home-loading", path: board("home", "loading"), busyOk: true },
    { name: "home-stale", path: board("home", "stale") },
    { name: "home-partial", path: board("home", "partial") },
    {
      name: "home-mainnet",
      path: board("home", "connected", "&net=mainnet"),
      settle: 5000,
    },
    {
      name: "wallets-sheet",
      path: board("home", "wallets"),
      viewportOnly: true,
    },
    { name: "more-sheet", path: board("home", "more"), viewportOnly: true },
    { name: "connect-choose", path: board("connect", "choose") },
    {
      name: "connect-connecting",
      path: board("connect", "connecting"),
      viewportOnly: true,
    },
    { name: "connect-rejected", path: board("connect", "rejected") },
    { name: "connect-create", path: board("connect", "create") },
    { name: "connect-connected", path: board("connect", "connected") },
    { name: "test-funds-start", path: board("testfunds", "start") },
    { name: "test-funds-checking", path: board("testfunds", "checking") },
    { name: "test-funds-done", path: board("testfunds", "done") },
    { name: "add-devnet", path: board("add", "") },
    { name: "add-mainnet", path: board("add", "", "&net=mainnet") },
    { name: "portfolio-devnet", path: board("portfolio", "loaded") },
    { name: "portfolio-hidden", path: board("portfolio", "hidden") },
    { name: "you", path: board("you", "wallet") },
    { name: "you-network", path: board("you", "network"), viewportOnly: true },
    {
      name: "you-currency",
      path: board("you", "currency"),
      viewportOnly: true,
    },
    { name: "you-wallets", path: board("you", "wallets"), viewportOnly: true },
  ],
};
