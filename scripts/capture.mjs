#!/usr/bin/env node
/**
 * Screenshots every listed state of the web app at the four checked widths, light and dark, in a
 * headless Chrome driven over the DevTools protocol (no extra packages). Each shot seeds the app's
 * own storage keys first (preferences, a cleared query cache), so a state comes from the same real
 * API the app uses. Shots that need the network held or cut use DevTools' request controls.
 *
 *   node scripts/capture.mjs <shots.mjs> <outDir> [--only name,name] [--widths 390,1200] [--themes dark]
 *
 * <shots.mjs> default-exports { origin, shots: [{ name, path (or ({ theme, width }) => path), prefs?, storage?, hold?, block?, offline?,
 * actions?: [{ js, wait }], settle?, busyOk? }] }.
 */
import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36";

const args = process.argv.slice(2);
const flag = (name) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? null : args[index + 1];
};
const [shotsFile, outDir] = args;
if (!shotsFile || !outDir) {
  console.error(
    "usage: node scripts/capture.mjs <shots.mjs> <outDir> [--only a,b] [--widths 390] [--themes dark]",
  );
  process.exit(2);
}
const { default: plan } = await import(pathToFileURL(resolve(shotsFile)).href);
const only = flag("only")?.split(",");
const widths = (flag("widths") ?? "1200,810,390,320").split(",").map(Number);
const themes = (flag("themes") ?? "dark,light").split(",");
mkdirSync(outDir, { recursive: true });

const profile = mkdtempSync(join(tmpdir(), "kanjo-capture-"));
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    // Chrome picks a free port and writes it to the profile, so nothing else on the machine collides.
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--hide-scrollbars",
    "--force-color-profile=srgb",
    "about:blank",
  ],
  { stdio: "ignore" },
);

const portFile = join(profile, "DevToolsActivePort");
for (let attempt = 0; attempt < 75 && !existsSync(portFile); attempt += 1)
  await sleep(200);
const port = readFileSync(portFile, "utf8").split("\n")[0];
let targets = [];
for (
  let attempt = 0;
  attempt < 50 && !(Array.isArray(targets) && targets.length);
  attempt += 1
) {
  await sleep(200);
  targets = await fetch(`http://127.0.0.1:${port}/json/list`)
    .then((r) => r.json())
    .catch(() => []);
}
const page = targets.find((t) => t.type === "page");
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok) => socket.addEventListener("open", ok, { once: true }));

let nextId = 0;
const pending = new Map();
const listeners = new Set();
socket.addEventListener("message", (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const { ok, fail } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) fail(new Error(`${message.error.message}`));
    else ok(message.result);
  } else if (message.method) for (const listen of listeners) listen(message);
});
const send = (method, params = {}) =>
  new Promise((ok, fail) => {
    const id = ++nextId;
    pending.set(id, { ok, fail });
    socket.send(JSON.stringify({ id, method, params }));
  });
const once = (method, timeout = 15_000) =>
  new Promise((ok) => {
    const done = (value) => {
      listeners.delete(listen);
      clearTimeout(timer);
      ok(value);
    };
    const listen = (message) =>
      message.method === method && done(message.params);
    const timer = setTimeout(() => done(null), timeout);
    listeners.add(listen);
  });
const evaluate = async (expression) => {
  const { result, exceptionDetails } = await send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (exceptionDetails)
    throw new Error(
      exceptionDetails.exception?.description ?? exceptionDetails.text,
    );
  return result.value;
};

await send("Page.enable");
await send("Runtime.enable");
await send("Network.enable");

// Requests a shot holds open (loading states) stay paused until the shot ends.
let holding = [];
listeners.add((message) => {
  if (message.method !== "Fetch.requestPaused") return;
  const { requestId, request } = message.params;
  if (holding.some((part) => request.url.includes(part))) return;
  void send("Fetch.continueRequest", { requestId }).catch(() => {});
});

let seedScript = null;
const written = [];
for (const shot of plan.shots) {
  if (only && !only.includes(shot.name)) continue;
  for (const theme of themes) {
    for (const width of shot.widths ?? widths) {
      const mobile = width < 810;
      const height = mobile ? 844 : 900;
      await send("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: mobile ? 2 : 1,
        mobile,
      });
      await send("Emulation.setUserAgentOverride", {
        userAgent: mobile ? ANDROID_UA : "",
      });
      await send("Emulation.setTouchEmulationEnabled", { enabled: mobile });
      await send("Emulation.setEmulatedMedia", {
        features: [
          { name: "prefers-color-scheme", value: theme },
          { name: "prefers-reduced-motion", value: "reduce" },
        ],
      });

      // Storage as the shot needs it, written before the app's own scripts run.
      const storage = {
        "kanjo.prefs": JSON.stringify({
          theme,
          welcomed: true,
          cluster: "devnet",
          hidden: false,
          wallets: [],
          active: null,
          ...plan.prefs,
          ...shot.prefs,
        }),
        ...(shot.storage ?? {}),
      };
      if (seedScript)
        await send("Page.removeScriptToEvaluateOnNewDocument", {
          identifier: seedScript,
        });
      ({ identifier: seedScript } = await send(
        "Page.addScriptToEvaluateOnNewDocument",
        {
          source: `if (!sessionStorage.getItem('capture.seeded')) { localStorage.clear(); sessionStorage.setItem('capture.seeded', '1'); for (const [k, v] of Object.entries(${JSON.stringify(storage)})) localStorage.setItem(k, v) }`,
        },
      ));
      await send("Network.setBlockedURLs", { urls: shot.block ?? [] });
      holding = shot.hold ?? [];
      if (holding.length)
        await send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });

      // A fresh document per shot: a blank page clears the seed mark, then the shot's URL loads.
      await send("Page.navigate", { url: `${plan.origin}/robots.txt` });
      await once("Page.loadEventFired");
      await evaluate("sessionStorage.clear()");
      const loaded = once("Page.loadEventFired");
      const path =
        typeof shot.path === "function"
          ? shot.path({ theme, width })
          : shot.path;
      await send("Page.navigate", { url: `${plan.origin}${path}` });
      await loaded;
      if (shot.offline) {
        await sleep(shot.settle ?? 2500);
        await send("Network.emulateNetworkConditions", {
          offline: true,
          latency: 0,
          downloadThroughput: -1,
          uploadThroughput: -1,
        });
        await evaluate(`window.dispatchEvent(new Event('offline'))`);
      }
      for (const action of shot.actions ?? []) {
        await evaluate(action.js);
        await sleep(action.wait ?? 600);
      }
      await sleep(shot.settle ?? 2500);
      if (!shot.busyOk) {
        for (let i = 0; i < 20; i += 1) {
          if (
            !(await evaluate(`!!document.querySelector('[aria-busy="true"]')`))
          )
            break;
          await sleep(400);
        }
      }

      // Tall pages are captured whole: the viewport grows to the page, fixed bars stay at its foot.
      const full = await evaluate(
        `Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)`,
      );
      if (!shot.viewportOnly && full > height) {
        await send("Emulation.setDeviceMetricsOverride", {
          width,
          height: Math.min(full, 6000),
          deviceScaleFactor: mobile ? 2 : 1,
          mobile,
        });
        await sleep(500);
      }
      const { data } = await send("Page.captureScreenshot", { format: "png" });
      const file = join(outDir, `${shot.name}-${width}-${theme}.png`);
      writeFileSync(file, Buffer.from(data, "base64"));
      written.push(file);
      console.log(file);

      if (holding.length) await send("Fetch.disable");
      holding = [];
      if (shot.offline)
        await send("Network.emulateNetworkConditions", {
          offline: false,
          latency: 0,
          downloadThroughput: -1,
          uploadThroughput: -1,
        });
    }
  }
}

socket.close();
chrome.kill();
await sleep(300);
rmSync(profile, { recursive: true, force: true });
console.log(`${written.length} screenshots`);
