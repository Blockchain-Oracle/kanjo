// Render the README and guide diagrams in the v3 look, with Google Sans Flex loaded
// before Mermaid measures any label (mmdc measures first, so wide labels clip).
// Run from the repository root with Mermaid CLI installed globally and Google Chrome:
//   node .github/diagrams/render.mjs
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const cli = join(execSync('npm root -g').toString().trim(), '@mermaid-js/mermaid-cli/node_modules')
const { default: puppeteer } = await import(join(cli, 'puppeteer-core/lib/esm/puppeteer/puppeteer-core.js'))
const mermaid = readFileSync(join(cli, 'mermaid/dist/mermaid.min.js'), 'utf8')
const font = readFileSync('apps/web/public/fonts/google-sans-flex-latin.woff2').toString('base64')
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const background = { light: '#ffffff', dark: '#111110' }

const browser = await puppeteer.launch({ executablePath: chrome, headless: 'shell' })
try {
  for (const name of ['payment', 'system']) {
    for (const mode of ['light', 'dark']) {
      const page = await browser.newPage()
      await page.setViewport({ width: 1600, height: 1200, deviceScaleFactor: 2 })
      await page.setContent(`<!doctype html><style>
        @font-face{font-family:'Google Sans Flex';src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:100 900}
        html,body{margin:0;background:${background[mode]}}#out{display:inline-block;padding:24px}</style>
        <div id="out"></div><script>${mermaid}</script>`)
      await page.evaluate(
        async (config, source) => {
          await document.fonts.load('17px "Google Sans Flex"')
          await document.fonts.ready
          window.mermaid.initialize({ startOnLoad: false, ...config })
          const { svg } = await window.mermaid.render('d', source)
          const out = document.getElementById('out')
          out.innerHTML = svg
          // Draw at the diagram's own size, not squeezed to the container.
          const el = out.querySelector('svg')
          const { width, height } = el.viewBox.baseVal
          el.setAttribute('width', String(width))
          el.setAttribute('height', String(height))
          el.style.maxWidth = 'none'
        },
        JSON.parse(readFileSync(`.github/diagrams/mermaid-${mode}.json`, 'utf8')),
        readFileSync(`.github/diagrams/${name}.mmd`, 'utf8'),
      )
      const out = await page.$('#out')
      await out.screenshot({ path: `apps/site/public/diagrams/${name}-${mode}.png` })
      await page.close()
    }
  }
} finally {
  await browser.close()
}
