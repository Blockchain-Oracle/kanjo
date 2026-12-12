// Run after exporting the site, with Playwright Core installed and a local preview open.
import { chromium } from 'playwright-core'
import { fileURLToPath } from 'node:url'

const origin = process.argv[2] || 'http://localhost:3000'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  for (const colorScheme of ['light','dark']) {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 640 },
      deviceScaleFactor: 2,
      colorScheme,
      reducedMotion: 'reduce',
    })
    await page.goto(origin)
    await page.waitForFunction(theme => document.documentElement.classList.contains(theme), colorScheme)
    await page.addStyleTag({content:`
      html {scrollbar-gutter:auto}
      .kj-header,.kj-actions,.kj-practice,.kj-skip,.kj-caption,.kj-feature,.kj-resources,.kj-story,.kj-footer {display:none!important}
      .kj-hero{min-height:640px;height:640px;grid-template-columns:1fr 1fr}
      .kj-art .kj-phone{width:37%}
      .kj-art .kj-front{left:10%}
      .kj-art .kj-back{right:9%}
      .kj-copy:after{content:'Devnet checkout · Price data by CoinGecko';display:block;margin-top:40px;font-size:16px;color:var(--kj-muted)}
    `})
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all([...document.querySelectorAll('.kj-art img')].map(img=>img.decode()))
    })
    await page.screenshot({path:fileURLToPath(new URL('../assets/banner-'+colorScheme+'.png',import.meta.url))})
    await page.close()
  }
} finally {
  await browser.close()
}
