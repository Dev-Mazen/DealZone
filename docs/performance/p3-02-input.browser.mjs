// Exercise the real built login form and password input with a local static host.
import assert from 'node:assert/strict'
import { readFile, readdir, mkdir } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { extname, resolve, sep } from 'node:path'

const [, , buildDir, output, screenshots] = process.argv
assert(buildDir && output && screenshots,
  'Usage: node p3-02-input.browser.mjs BUILD_DIR OUTPUT_JSON SCREENSHOT_DIR')
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.DEALZONE_PLAYWRIGHT || 'playwright')
const root = resolve(buildDir)
const files = new Map()
const mime = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
}
for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue
  const absolute = resolve(entry.parentPath, entry.name)
  assert(absolute.startsWith(root + sep), 'Unexpected build file path')
  files.set('/' + absolute.slice(root.length + 1).replaceAll('\\', '/'), await readFile(absolute))
}
assert(files.has('/index.html'), 'Production build does not contain index.html')
const server = createServer((req, res) => {
  if (req.method !== 'GET' || !req.url?.startsWith('/') || req.url.startsWith('//')) {
    res.writeHead(403).end()
    return
  }
  const path = new URL(req.url, 'http://127.0.0.1').pathname
  if (path.split('/').some(part => part === '..')) {
    res.writeHead(403).end()
    return
  }
  const bytes = files.get(path) ?? (!path.split('/').at(-1).includes('.') ? files.get('/index.html') : null)
  if (!bytes) {
    res.writeHead(404).end()
    return
  }
  res.writeHead(200, {
    'Content-Type': mime[extname(path)] || 'text/html',
    'Cache-Control': 'no-store',
  }).end(bytes)
})
await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
const origin = 'http://127.0.0.1:' + server.address().port
const widths = [320, 390, 768, 1440]
const samples = []
let browser
await mkdir(screenshots, { recursive: true })
try {
  browser = await chromium.launch({
    executablePath: process.env.DEALZONE_CHROME,
    headless: true,
    args: ['--disable-background-networking'],
  })
  for (const width of widths) for (const language of ['en', 'ar']) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      locale: language === 'ar' ? 'ar-EG' : 'en-US',
      reducedMotion: 'reduce',
    })
    try {
      await context.route('**/*', route =>
        new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', error => errors.push(error.message))
      await page.addInitScript(lang => localStorage.setItem('dz_lang', lang), language)
      await page.goto(origin + '/login')
      const email = page.locator('input[type="email"]')
      const password = page.locator('input').nth(1)
      await email.waitFor()
      const initialId = await password.getAttribute('id')
      await email.focus()
      await page.keyboard.press('Tab')
      assert.equal(await page.evaluate(() => document.activeElement.type), 'password')
      await page.keyboard.press('Tab')
      const reveal = page.getByRole('button', { name: 'Show password' })
      await reveal.waitFor()
      assert.equal(await reveal.evaluate(el => document.activeElement === el), true)
      await reveal.evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished.catch(() => {}))))
      const focusStyle = await reveal.evaluate(el => {
        const style = getComputedStyle(el)
        return { outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth, outlineColor: style.outlineColor }
      })
      assert.equal(focusStyle.outlineStyle, 'solid')
      assert.notEqual(focusStyle.outlineWidth, '0px')
      assert.equal(focusStyle.outlineColor, 'rgb(0, 217, 245)')
      await page.keyboard.press('Enter')
      assert.equal(await password.getAttribute('type'), 'text')
      assert.equal(await password.getAttribute('id'), initialId)
      assert.equal(await page.getByRole('button', { name: 'Hide password' }).evaluate(el => document.activeElement === el), true)
      await page.keyboard.press('Space')
      assert.equal(await password.getAttribute('type'), 'password')
      assert.equal(await password.getAttribute('id'), initialId)
      assert.equal(await email.getAttribute('aria-invalid'), 'false')
      const filename = language + '-' + width + '.png'
      await page.screenshot({ path: resolve(screenshots, filename), fullPage: true })
      assert.deepEqual(errors, [], errors.join('; '))
      samples.push({ language, width, initialPasswordId: initialId, focusStyle, passwordRemainsHidden: true, pageErrors: errors })
    } finally {
      await context.close()
    }
  }
  await (await import('node:fs/promises')).writeFile(output, JSON.stringify({
    inspectedAt: new Date().toISOString(),
    build: root,
    route: '/login',
    widths,
    languages: ['en', 'ar'],
    checks: samples.length * 4,
    samples,
  }, null, 2))
  console.log(JSON.stringify({ build: root, samples: samples.length, widths, languages: ['en', 'ar'], result: 'passed' }, null, 2))
} finally {
  await browser?.close()
  await new Promise(resolveClose => server.close(resolveClose))
}
