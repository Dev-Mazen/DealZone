// Compare real production CSS and representative routes using synthetic local API data.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { resolve, join } from 'node:path'

const [, , beforeDir, afterDir, output, screenshots] = process.argv
assert(beforeDir && afterDir && output && screenshots,
  'Usage: node p2-02-theme.browser.mjs BEFORE_BUILD AFTER_BUILD OUTPUT_JSON SCREENSHOT_DIR')
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.DEALZONE_PLAYWRIGHT || 'playwright')
const sha = x => createHash('sha256').update(x).digest('hex')
const widths = [320, 390, 640, 768, 1024, 1280, 1536]
const rfqId = '00000000-0000-4000-8000-000000004001'
const supplierId = '00000000-0000-4000-8000-000000009002'
const unitId = '00000000-0000-4000-8000-000000001001'
const unit = { id: unitId, code: 'kg', nameAr: 'كيلوجرام', nameEn: 'Kilogram', symbol: 'kg', symbolAr: 'كجم', symbolEn: 'kg' }
const products = Array.from({ length: 3 }, (_, i) => ({
  id: 'product-' + i, nameAr: 'حديد تجريبي ' + (i + 1), nameEn: 'Fixture Steel ' + (i + 1),
  categoryId: 'metals', categoryNameAr: 'معادن', categoryNameEn: 'Metals',
  supplierCompanyId: supplierId, supplierCompanyName: 'Fixture Supplier',
  pricingMode: 'Fixed', unit: 'kg', unitPrice: 100 + i, minimumOrderQuantity: 1, availableQuantity: 100,
}))
const rfq = {
  id: rfqId, rfqNumber: 'RFQ-THEME-1', title: 'Theme RFQ', status: 'Published', deliveryGovernorate: 'Cairo',
  items: products.map((p, i) => ({
    id: 'line-' + i, materialNameEn: p.nameEn, materialNameAr: p.nameAr,
    quantity: 10 * (i + 1), unitOfMeasureId: unitId, targetPricePerUnit: p.unitPrice,
  })),
}
const user = {
  id: 'fixture-user', fullName: 'Fixture Supplier', isEmailConfirmed: true, isSystemAdmin: false,
  company: { id: supplierId, legalName: 'Fixture Supplier', companyType: 'Supplier', role: 'SalesManager', canPerformCommercialActivities: true },
}
const unexpected = new Set()
function api(path) {
  if (path === '/api/v1/auth/me') return user
  if (path === '/api/v1/notifications/unread-count') return { unreadCount: 0 }
  if (path === '/api/v1/catalog/categories') return [{ id: 'metals', nameAr: 'معادن', nameEn: 'Metals', isMarketplaceAllowed: true }]
  if (path === '/api/v1/catalog/units') return [unit]
  if (path === '/api/v1/catalog/products') return { items: products, totalCount: 3, pageNumber: 1, pageSize: 100, totalPages: 1 }
  if (path === '/api/v1/rfqs/' + rfqId) return rfq
  unexpected.add(path)
  return null
}
const mime = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg', '.ico': 'image/x-icon' }
async function host(directory) {
  const root = resolve(directory), assets = new Map(), manifest = []
  for (const f of await readdir(root, { recursive: true, withFileTypes: true })) {
    if (!f.isFile()) continue
    const name = join(f.parentPath, f.name), bytes = await readFile(name)
    const key = '/' + name.slice(root.length + 1).replaceAll('\\', '/')
    assets.set(key, bytes)
    manifest.push({ path: key, bytes: bytes.length, sha256: sha(bytes) })
  }
  assert(assets.has('/index.html'))
  const server = createServer((req, res) => {
    if (req.method !== 'GET' || !req.url?.startsWith('/') || req.url.startsWith('//')) { res.writeHead(403).end(); return }
    const path = new URL(req.url, 'http://127.0.0.1').pathname
    if (path.startsWith('/api/v1/')) {
      const data = api(path)
      res.writeHead(data === null ? 501 : 200, { 'Content-Type': 'application/json' }).end(JSON.stringify(data))
    } else {
      const bytes = assets.get(path) ?? (!path.split('/').at(-1).includes('.') ? assets.get('/index.html') : null)
      if (!bytes) { res.writeHead(404).end(); return }
      const ext = path.slice(path.lastIndexOf('.'))
      res.writeHead(200, { 'Content-Type': mime[ext] || 'text/html', 'Cache-Control': 'no-store' }).end(bytes)
    }
  })
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
  return { server, origin: 'http://127.0.0.1:' + server.address().port, manifest: manifest.sort((a, b) => a.path.localeCompare(b.path)) }
}
const cssSource = await readFile(resolve('frontend/src/styles/globals.css'), 'utf8')
const legacyVariables = [...cssSource.match(/:root\s*\{([\s\S]*?)\n\}/)[1].matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1])
const routes = [
  { name: 'login', path: '/login', ready: p => p.locator('input[type="email"]').waitFor(), focus: 'input[type="email"]', next: 'input[type="password"]' },
  { name: 'catalog', path: '/marketplace', ready: p => p.getByText(/Fixture Steel 1|حديد تجريبي 1/).first().waitFor(), focus: 'main input', next: null },
  { name: 'offer', path: '/rfqs/' + rfqId + '/submit-offer', ready: p => p.locator('input[name="items.0.unitPrice"]').waitFor(), focus: 'input[name="items.0.unitPrice"]', next: 'input[name="items.0.notes"]' },
]
const fontCache = new Map(), fontFailures = new Set(), samples = [], hosts = []
let browser
await mkdir(screenshots, { recursive: true })
try {
  hosts.push(await host(beforeDir), await host(afterDir))
  browser = await chromium.launch({ executablePath: process.env.DEALZONE_CHROME, headless: true, args: ['--disable-background-networking'] })
  // Prime only the declared public font CDN. Subsequent comparisons replay identical bytes or identical fallbacks.
  for (const language of ['en', 'ar']) {
    const context = await browser.newContext({ viewport: { width: 1024, height: 900 } })
    try {
      await context.route('**/*', async route => {
        const url = new URL(route.request().url())
        if (hosts.some(h => h.origin === url.origin)) return route.continue()
        if (url.protocol !== 'https:' || !['fonts.googleapis.com', 'fonts.gstatic.com'].includes(url.hostname)) return route.abort()
        try {
          const response = await route.fetch({ timeout: 12000, maxRedirects: 0 })
          assert.equal(response.status(), 200)
          const body = await response.body(), contentType = response.headers()['content-type']
          fontCache.set(url.href, { body, contentType })
          await route.fulfill({ status: 200, contentType, body })
        } catch {
          fontFailures.add(url.hostname)
          await route.abort()
        }
      })
      const page = await context.newPage()
      await page.addInitScript(lang => localStorage.setItem('dz_lang', lang), language)
      await page.goto(hosts[0].origin + '/login')
      await page.evaluate(() => document.fonts.ready)
      await page.evaluate(() => Promise.all([document.fonts.load('16px Inter'), document.fonts.load('16px Cairo')]))
    } finally { await context.close() }
  }
  console.error(`Font responses cached: ${fontCache.size}; failed hosts: ${[...fontFailures].join(', ') || 'none'}`)
  for (const width of widths) for (const language of ['en', 'ar']) {
    for (const route of routes) {
      const pair = []
      for (let version = 0; version < 2; version++) {
        const state = version ? 'after' : 'before', context = await browser.newContext({
          viewport: { width, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce', locale: language === 'ar' ? 'ar-EG' : 'en-US', timezoneId: 'UTC',
        })
        try {
          await context.route('**/*', async request => {
            const url = new URL(request.request().url())
            if (url.origin === hosts[version].origin) return request.continue()
            const cached = fontCache.get(url.href)
            return cached ? request.fulfill({ status: 200, contentType: cached.contentType, body: cached.body }) : request.abort()
          })
          const page = await context.newPage(), errors = []
          page.on('pageerror', e => errors.push(e.message))
          await page.addInitScript(({ language, authenticated }) => {
            localStorage.setItem('dz_lang', language)
            if (authenticated) { localStorage.setItem('dz_access', 'fixture-local'); localStorage.setItem('dz_refresh', 'fixture-local') }
          }, { language, authenticated: route.name === 'offer' })
          await page.goto(hosts[version].origin + route.path)
          await route.ready(page)
          await page.evaluate(() => document.fonts.ready)
          await page.evaluate(() => Promise.all([...document.images].filter(i => i.complete).map(i => i.decode().catch(() => {}))))
          const values = await page.evaluate(variables => {
            const doc = document.documentElement, body = getComputedStyle(document.body), root = getComputedStyle(doc)
            const properties = ['color', 'backgroundColor', 'fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'borderRadius', 'paddingInlineStart', 'paddingInlineEnd', 'marginInlineStart', 'marginInlineEnd', 'display', 'direction']
            const elements = [...document.querySelectorAll('main,main h1,main h2,main h3,main p,main input,main button,main label')].map(el => {
              const style = getComputedStyle(el), rect = el.getBoundingClientRect()
              return { tag: el.tagName, text: el.tagName === 'INPUT' ? el.name || el.type : el.textContent.slice(0, 100),
                style: Object.fromEntries(properties.map(p => [p, style[p]])),
                rect: [rect.x, rect.y, rect.width, rect.height].map(n => Math.round(n * 100) / 100) }
            })
            return { dir: doc.dir, language: doc.lang, bodyFont: body.fontFamily,
              variables: Object.fromEntries(variables.map(v => [v, root.getPropertyValue(v).trim()])), elements,
              scrollWidth: doc.scrollWidth, clientWidth: doc.clientWidth,
              pageAnimation: getComputedStyle(document.querySelector('.page-transition')).animationName,
              submitContrast: [...document.querySelectorAll('main form button[type="submit"]')].map(el => {
                const s = getComputedStyle(el)
                const channels = color => color.match(/[\d.]+/g).slice(0, 3).map(Number).map(c => {
                  c /= 255
                  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
                })
                const light = color => channels(color).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0)
                const fg = light(s.color), bg = light(s.backgroundColor)
                return { text: el.textContent, foreground: s.color, background: s.backgroundColor, ratio: +((Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)).toFixed(3) }
              }),
            }
          }, legacyVariables)
          assert.equal(values.dir, language === 'ar' ? 'rtl' : 'ltr')
          assert(values.bodyFont.startsWith(language === 'ar' ? 'Cairo' : 'Inter'))
          assert.equal(values.pageAnimation, 'none')
          assert(values.submitContrast.every(pair => pair.ratio >= 4.5), 'Selected submit text contrast must reach 4.5:1')
          const cdp = await context.newCDPSession(page)
          await cdp.send('DOM.enable'); await cdp.send('CSS.enable')
          const { root } = await cdp.send('DOM.getDocument')
          const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: 'main h1,main h2' })
          const platformFonts = nodeId ? (await cdp.send('CSS.getPlatformFontsForNode', { nodeId })).fonts : []
          const filename = `${state}-${route.name}-${language}-${width}.png`
          await page.screenshot({ path: join(screenshots, filename), animations: 'disabled', fullPage: true })
          await page.locator(route.focus).first().focus()
          await page.keyboard.press('Tab')
          if (route.next) assert(await page.locator(route.next).evaluate(el => el === document.activeElement))
          await page.evaluate(() => Promise.all(document.getAnimations()
            .filter(a => a.effect?.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => {}))))
          const keyboard = await page.evaluate(() => {
            const el = document.activeElement, s = getComputedStyle(el)
            return { tag: el.tagName, type: el.type || null, outlineStyle: s.outlineStyle, outlineWidth: s.outlineWidth, outlineColor: s.outlineColor, boxShadow: s.boxShadow }
          })
          assert.notEqual(keyboard.tag, 'BODY')
          assert(keyboard.outlineStyle !== 'none' || keyboard.boxShadow !== 'none', 'Focused element must have an outline or ring')
          if (width === 390 && route.name === 'offer') {
            await page.emulateMedia({ reducedMotion: 'no-preference' })
            assert.equal(await page.locator('.page-transition').evaluate(el => getComputedStyle(el).animationDuration), '0.2s')
          }
          assert.deepEqual(errors, [])
          assert.equal(unexpected.size, 0, [...unexpected].join(', '))
          pair.push({ state, route: route.name, language, width, values, keyboard, platformFonts, screenshot: filename })
        } finally { await context.close() }
      }
      assert.deepEqual(pair[0].values, pair[1].values, `Computed style/layout difference: ${route.name}/${language}/${width}`)
      assert.deepEqual(pair[0].keyboard, pair[1].keyboard, `Keyboard difference: ${route.name}/${language}/${width}`)
      assert.deepEqual(pair[0].platformFonts, pair[1].platformFonts, `Rendered font difference: ${route.name}/${language}/${width}`)
      samples.push(...pair)
    }
    console.error(`Verified ${width}px / ${language} (${samples.length} captures)`)
  }
  await writeFile(output, JSON.stringify({
    dateUtc: new Date().toISOString(), browser: browser.version(), widths, languages: ['en', 'ar'],
    routes: routes.map(r => r.name), fontFailures: [...fontFailures],
    fontResponses: [...fontCache].map(([url, x]) => ({ host: new URL(url).hostname, path: new URL(url).pathname, bytes: x.body.length, sha256: sha(x.body) })),
    builds: hosts.map(h => h.manifest), screenshots: resolve(screenshots), samples,
  }, null, 2) + '\n')
} finally {
  await browser?.close()
  await Promise.all(hosts.map(h => new Promise(done => h.server.close(done))))
}
