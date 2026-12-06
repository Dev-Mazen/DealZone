// Local-only benchmark. Run against a production build with VITE_API_BASE_URL=/api/v1.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'

const [, , directory, output, repetitions = '3', selectedScenario, language = 'en'] = process.argv
const n = Number(repetitions)
assert(directory && output && Number.isInteger(n) && n > 0 && ['en', 'ar'].includes(language),
  'Usage: node p0-04-browser.mjs BUILD_DIR OUTPUT_JSON [REPETITIONS] [SCENARIO] [en|ar]')
const require = createRequire(import.meta.url)
const playwright = process.env.DEALZONE_PLAYWRIGHT || 'playwright'
const { chromium } = require(playwright)
const playwrightVersion = require(join(dirname(require.resolve(playwright)), 'package.json')).version
const sha = data => createHash('sha256').update(data).digest('hex')
const gzip = data => gzipSync(data, { level: 6 })
const root = resolve(directory)
const contentTypes = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8', json: 'application/json; charset=utf-8',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  webp: 'image/webp', ico: 'image/x-icon', woff2: 'font/woff2', webmanifest: 'application/manifest+json',
}
const assets = new Map()
for (const file of (await readdir(root, { recursive: true, withFileTypes: true })).filter(f => f.isFile())) {
  const absolute = join(file.parentPath, file.name)
  const name = absolute.slice(root.length).replaceAll('\\', '/')
  const data = await readFile(absolute)
  const ext = name.split('.').at(-1).toLowerCase()
  const compressed = ['js', 'css', 'html', 'svg', 'json'].includes(ext) ? gzip(data) : null
  assets.set(name, { data, compressed, ext })
}
const index = assets.get('/index.html')
assert(index, 'Build has no index.html')
assert([...assets.values()].some(a => a.ext === 'js' && /["'\x60]\/api\/v1["'\x60]/.test(a.data.toString())), 'Build must include a relative API base')
const manifest = [...assets].sort(([a], [b]) => a.localeCompare(b)).map(([path, a]) => ({
  path, rawBytes: a.data.length, gzipBytes: a.compressed?.length ?? null, sha256: sha(a.data),
}))

const baselineDate = '2026-11-20T10:00:00Z'
const future = '2099-01-01T12:00:00Z'
const uid = value => '00000000-0000-4000-8000-' + String(value).padStart(12, '0')
const rows = (count, generate) => Array.from({ length: count }, (_, i) => generate(i + 1))
const buyer = uid(9001)
const supplier = uid(9002)
const companyFields = { buyerCompanyId: buyer, supplierCompanyId: supplier, buyerCompanyName: 'Fixture Buyer', supplierCompanyName: 'Fixture Supplier' }
const categories = rows(6, i => ({ id: uid(1000 + i), nameEn: 'Category ' + i, nameAr: 'فئة ' + i, isMarketplaceAllowed: true }))
const units = rows(6, i => ({ id: uid(2000 + i), symbol: i === 1 ? 'kg' : 'u' + i, nameEn: 'Unit ' + i }))
const products = rows(36, i => ({
  id: uid(3000 + i), nameEn: 'Fixture Product ' + i, nameAr: 'منتج ' + i,
  supplierCompanyId: uid(9002 + i % 4), supplierCompanyName: 'Fixture Supplier ' + (i % 4 + 1),
  categoryId: categories[(i - 1) % 6].id, categoryNameEn: categories[(i - 1) % 6].nameEn,
  pricingMode: i % 3 ? 'Fixed' : 'Negotiable', unitPrice: i % 3 ? 100 + i : null,
  currency: 'EGP', unit: 'kg', minimumOrderQuantity: 8 + i, deliveryLeadTimeDays: 7,
  specifications: 'Synthetic commercial grade. Packed, weighed and labelled before shipment.',
}))
const rfqs = rows(24, i => ({
  id: uid(4000 + i), rfqNumber: 'RFQ-FIXTURE-' + i, title: 'Fixture RFQ ' + i,
  ...companyFields, status: i <= 18 ? 'Published' : 'Closed', closingDateUtc: future,
  publishedAtUtc: baselineDate, createdAtUtc: baselineDate, deliveryCity: 'Fixture City',
  deliveryGovernorate: 'Cairo', offersCount: i % 6, itemCount: 3, currency: 'EGP',
  items: rows(3, j => ({
    id: uid(5000 + i * 10 + j), lineNumber: j, materialName: 'Fixture Material ' + j,
    materialNameEn: 'Fixture Material ' + j, materialCode: 'FX-' + j, quantity: j * 10,
    unitCode: 'KG', unitOfMeasureId: units[0].id, targetPricePerUnit: j * 100,
  })),
}))
const offers = rows(12, i => ({
  id: uid(6000 + i), offerNumber: 'OFFER-FIXTURE-' + i, rfqTitle: rfqs[i - 1].title,
  rfqNumber: rfqs[i - 1].rfqNumber, status: 'Submitted', supplierCompanyName: companyFields.supplierCompanyName,
  totalAmount: 1700 + i, currency: 'EGP',
}))
const negotiations = rows(12, i => ({
  id: uid(7000 + i), negotiationNumber: 'NEG-FIXTURE-' + i, productNameEn: 'Fixture Negotiation ' + i,
  ...companyFields, status: i <= 8 ? 'Pending' : 'Accepted', currency: 'EGP', productUnit: 'kg',
  createdAtUtc: baselineDate, currentUnitPrice: i * 100, quantity: 12, currentRound: 3,
  lastActionByCompanyId: supplier,
  revisions: rows(3, j => ({
    revisionNumber: j, proposedByCompanyId: j % 2 ? supplier : buyer, createdAtUtc: baselineDate,
    unitPrice: i * 100 + j, quantity: 12,
  })),
}))
const deals = rows(16, i => ({
  id: uid(8000 + i), dealNumber: 'DEAL-FIXTURE-' + i, rfqTitle: 'Fixture Deal ' + i,
  ...companyFields, status: ['Completed', 'Confirmed', 'AwaitingConfirmation', 'InProgress'][(i - 1) % 4],
  createdAtUtc: baselineDate, currency: 'EGP', agreedPrice: i * 400, confirmedByBuyer: true,
  confirmedBySupplier: true, commercialTerms: { paymentTerms: 'Synthetic terms', leadTimeDays: 7 },
  items: [{ materialName: 'Fixture material', quantity: 12, unitPrice: 20, totalPrice: 240 }],
}))
function pageOf(items, query) {
  const pageNumber = Number(query.get('pageNumber')) || 1
  const pageSize = Number(query.get('pageSize')) || 20
  return { items: items.slice((pageNumber - 1) * pageSize, pageNumber * pageSize), pageNumber, pageSize, totalCount: items.length, totalPages: Math.ceil(items.length / pageSize) }
}
function fixtureUser(role) {
  return {
    id: uid(role === 'Supplier' ? 9102 : 9101), fullName: 'Fixture ' + role,
    isSystemAdmin: false, isEmailConfirmed: true, preferredLanguage: 'en',
    company: { id: role === 'Supplier' ? supplier : buyer, companyType: role, legalName: 'Fixture ' + role,
      role: role === 'Supplier' ? 'SalesManager' : 'ProcurementManager', canPerformCommercialActivities: true },
  }
}
const submitted = new Set()
const apiEvidence = new Map()
const unexpected = new Set()
function stub(method, url, marker) {
  const path = url.pathname.slice('/api/v1'.length)
  const query = url.searchParams
  const role = marker.startsWith('fixture-Supplier-') ? 'Supplier' : 'Buyer'
  const list = items => pageOf(query.has('status') ? items.filter(x => x.status === query.get('status')) : items, query)
  if (method === 'POST' && path === '/auth/login') return [200, { accessToken: 'fixture-Buyer-login', refreshToken: 'fixture-local' }]
  if (method === 'POST' && path === '/rfqs/' + rfqs[0].id + '/offers') {
    assert.equal(role, 'Supplier')
    submitted.add(marker)
    return [201, offers[0]]
  }
  if (method === 'GET') {
    if (path === '/auth/me') return [200, fixtureUser(role)]
    if (path === '/notifications/unread-count') return [200, { unreadCount: 0 }]
    if (path === '/catalog/categories') return [200, categories]
    if (path === '/catalog/units') return [200, units]
    if (path === '/catalog/products') return [200, list(products)]
    if (path === '/rfqs') return [200, list(rfqs.filter(x => x.status === 'Published').map(({ items, ...x }) => x))]
    if (path === '/rfqs/mine') return [200, list(rfqs.map(({ items, ...x }) => x))]
    if (path === '/rfqs/' + rfqs[0].id) return [200, { ...rfqs[0], isOwner: role === 'Buyer' }]
    if (path === '/rfqs/' + rfqs[0].id + '/offers/mine') return [200, submitted.has(marker) ? offers[0] : null]
    if (path === '/rfqs/' + rfqs[0].id + '/offers') return [200, offers.slice(0, 3)]
    if (path === '/offers/received' || path === '/offers/mine') return [200, list(offers)]
    if (path === '/negotiations/mine') return [200, list(negotiations.map(({ revisions, ...x }) => x))]
    if (path === '/negotiations/' + negotiations[0].id) return [200, negotiations[0]]
    if (path === '/deals/mine') return [200, list(deals.map(({ items, commercialTerms, ...x }) => x))]
    if (path === '/deals/' + deals[0].id) return [200, deals[0]]
    if (path === '/deals/' + deals[0].id + '/shipments' || path === '/deals/' + deals[0].id + '/reviews') return [200, []]
  }
  unexpected.add(method + ' ' + path)
  return [501, { detail: 'Unmapped synthetic route' }]
}

function send(res, bytes, type, { compressed, status = 200, cache = 'no-store' } = {}) {
  res.writeHead(status, {
    'Content-Type': type, 'Content-Length': (compressed || bytes).length,
    'Cache-Control': cache, Vary: 'Accept-Encoding', ...(compressed ? { 'Content-Encoding': 'gzip' } : {}),
  })
  res.end(compressed || bytes)
}
const server = createServer((req, res) => {
  if (!req.url?.startsWith('/') || req.url.startsWith('//')) { res.writeHead(403).end(); return }
  const url = new URL(req.url, 'http://127.0.0.1')
  const acceptsGzip = /\bgzip\b/.test(req.headers['accept-encoding'] || '')
  if (url.pathname.startsWith('/api/v1/')) {
    req.resume()
    const [status, value] = stub(req.method, url, (req.headers.authorization || '').replace(/^Bearer /, ''))
    const body = Buffer.from(JSON.stringify(value))
    const compressed = gzip(body)
    const key = [req.method, url.pathname, status].join(' ')
    const tally = apiEvidence.get(key) || { requests: 0, rawBytes: new Set(), gzipBytes: new Set() }
    tally.requests++
    tally.rawBytes.add(body.length)
    tally.gzipBytes.add(compressed.length)
    apiEvidence.set(key, tally)
    send(res, body, contentTypes.json, { status, compressed: acceptsGzip ? compressed : null })
    return
  }
  const asset = assets.get(url.pathname) ?? (req.method === 'GET' && !url.pathname.split('/').at(-1).includes('.') ? index : null)
  if (!asset) { res.writeHead(404).end(); return }
  const cache = url.pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-store'
  send(res, asset.data, contentTypes[asset.ext] || 'application/octet-stream', { compressed: acceptsGzip ? asset.compressed : null, cache })
})
// This server also serves as a rejecting proxy. It never forwards requests.
server.on('connect', (req, socket) => socket.destroy())
await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
const origin = 'http://127.0.0.1:' + server.address().port

const desktop = { key: 'desktop', viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false,
  cpu: 1, latencyMs: 20, downKbps: 20000, upKbps: 10000 }
const mobile = { key: 'mobile', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  cpu: 4, latencyMs: 80, downKbps: 4000, upKbps: 1500 }
const heading = (p, name) => p.getByRole('heading', { name, exact: true })
const visible = (p, value) => p.getByText(value, { exact: true }).first().waitFor()
const firstOfferInput = p => p.locator('input[name="items.0.unitPrice"]')
const action = (page, locator) => page.evaluate(() => performance.now()).then(async start => {
  await locator.click()
  return start
})
const scenarios = [
  { name: 'catalog', path: '/marketplace', role: 'Public', ready: p => visible(p, 'Fixture Product 1'), proceed: async p => {
    const start = await action(p, p.getByRole('button', { name: 'Show more', exact: true }))
    await visible(p, 'Fixture Product 13')
    return { start, label: 'show-more-cards' }
  } },
  { name: 'rfq', path: '/rfqs', role: 'Supplier', ready: p => visible(p, 'Fixture RFQ 1'), proceed: async p => {
    const start = await action(p, p.getByText('Fixture RFQ 1', { exact: true }).first())
    await heading(p, 'Fixture RFQ 1').waitFor()
    return { start, label: 'detail' }
  } },
  { name: 'offer', path: '/rfqs/' + rfqs[0].id + '/submit-offer', role: 'Supplier', ready: p => firstOfferInput(p).first().waitFor(), proceed: async p => {
    for (let i = 0; i < 3; i++) await p.locator('input[name="items.' + i + '.unitPrice"]').fill(String(100 + i))
    await p.locator('input[name=paymentTerms]').fill('Synthetic net 30')
    await p.locator('input[name=validityDateUtc]').fill('2099-01-01')
    const start = await action(p, p.getByRole('button', { name: 'Submit Offer', exact: true }))
    await heading(p, 'Fixture RFQ 1').waitFor()
    return { start, label: 'submit-to-detail' }
  } },
  { name: 'negotiations', path: '/negotiations', role: 'Buyer', ready: p => visible(p, 'Fixture Negotiation 1'), proceed: async p => {
    const start = await action(p, p.getByRole('link', { name: 'Fixture Negotiation 1', exact: true }))
    await heading(p, 'Fixture Negotiation 1').waitFor()
    await visible(p, 'Round 3')
    return { start, label: 'detail' }
  } },
  { name: 'deals', path: '/deals', role: 'Buyer', ready: p => visible(p, 'DEAL-FIXTURE-1'), proceed: async p => {
    const start = await action(p, p.getByText('DEAL-FIXTURE-1', { exact: true }).first())
    await heading(p, 'Fixture Deal 1').waitFor()
    return { start, label: 'detail' }
  } },
  { name: 'auth', path: '/login', role: 'Sign-in', ready: p => p.locator('input[name=email]').waitFor(), proceed: async p => {
    await p.locator('input[name=email]').fill('fixture@example.test')
    await p.locator('input[name=password]').fill('synthetic-input-only')
    const start = await action(p, p.locator('button[type=submit]'))
    await heading(p, 'Welcome back, Fixture Buyer').waitFor()
    await visible(p, 'DEAL-FIXTURE-1')
    return { start, label: 'sign-in-to-dashboard' }
  } },
]

const measuredScenarios = selectedScenario ? scenarios.filter(s => s.name === selectedScenario) : scenarios
assert(measuredScenarios.length, 'Unknown scenario: ' + selectedScenario)

function init({ role, id, language }) {
  localStorage.setItem('dz_lang', language)
  localStorage.removeItem('dz_access')
  localStorage.removeItem('dz_refresh')
  if (role === 'Buyer' || role === 'Supplier') {
    localStorage.setItem('dz_access', 'fixture-' + role + '-' + id)
    localStorage.setItem('dz_refresh', 'fixture-local')
  }
  const lab = { lcpMs: null, cls: null, shifts: [] }
  window._performanceBaseline = lab
  if (PerformanceObserver.supportedEntryTypes.includes('largest-contentful-paint')) {
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) lab.lcpMs = entry.startTime
    }).observe({ type: 'largest-contentful-paint', buffered: true })
  }
  if (PerformanceObserver.supportedEntryTypes.includes('layout-shift')) {
    let score = 0, start = 0, last = 0
    lab.cls = 0
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) {
        if (e.hadRecentInput) continue
        lab.shifts.push({ value: e.value, at: e.startTime, sources: (e.sources || []).map(s => ({
          tag: s.node?.tagName, text: s.node?.textContent?.slice(0, 100),
          before: s.previousRect.toJSON(), after: s.currentRect.toJSON(),
        })) })
        if (score && e.startTime - last <= 1000 && e.startTime - start <= 5000) score += e.value
        else { score = e.value; start = e.startTime }
        last = e.startTime
        lab.cls = Math.max(lab.cls, score)
      }
    }).observe({ type: 'layout-shift', buffered: true })
  }
}

async function snapshot(page, start = 0) {
  const readyMs = await page.evaluate(() => new Promise(done =>
    requestAnimationFrame(() => requestAnimationFrame(() => done(performance.now())))))
  // Fixed observation window for buffered paint/layout callbacks and resources scheduled near readiness.
  await new Promise(done => setTimeout(done, 500))
  return page.evaluate(({ start, readyMs }) => {
    const resources = performance.getEntriesByType('resource').filter(e => e.startTime >= start && new URL(e.name).origin === location.origin)
    const metrics = {}
    for (const [label, ext] of [['js', '.js'], ['css', '.css']]) {
      const bundle = resources.filter(e => new URL(e.name).pathname.endsWith(ext))
      metrics[label] = {
        requests: bundle.length,
        cached: bundle.filter(e => !e.transferSize && e.decodedBodySize > 0).length,
        rawBytes: bundle.reduce((sum, e) => sum + e.decodedBodySize, 0),
        encodedBytes: bundle.reduce((sum, e) => sum + e.encodedBodySize, 0),
        transferBytes: bundle.reduce((sum, e) => sum + e.transferSize, 0),
        files: bundle.map(e => new URL(e.name).pathname),
      }
    }
    const nav = performance.getEntriesByType('navigation')[0]
    return {
      readyMs: Math.round(readyMs - start),
      ...(start === 0 ? {
        domContentLoadedMs: Math.round(nav.domContentLoadedEventEnd),
        fcpMs: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime) || null,
        lcpMs: Math.round(window._performanceBaseline.lcpMs) || null,
        cls: window._performanceBaseline.cls === null ? null : +window._performanceBaseline.cls.toFixed(5),
        shifts: window._performanceBaseline.shifts,
      } : {}),
      ...metrics,
    }
  }, { start, readyMs })
}

const samples = []
const startedDateUtc = new Date().toISOString()
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.DEALZONE_CHROME, headless: true,
    proxy: { server: origin, bypass: '127.0.0.1' },
    args: ['--disable-background-networking', '--disable-quic', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1'],
  })
  // Run public assets once in both profiles, outside the recorded samples, to warm the host and browser processes.
  const profiles = [desktop, mobile]
  for (const profile of profiles) {
    const priming = await browser.newContext({ viewport: profile.viewport, serviceWorkers: 'block' })
    const page = await priming.newPage()
    await page.goto(origin + '/marketplace')
    await scenarios[0].ready(page)
    await priming.close()
  }
  for (let run = 1; run <= n; run++) {
    for (const profile of profiles) {
      for (const scenario of measuredScenarios) {
        const context = await browser.newContext({
          viewport: profile.viewport, deviceScaleFactor: profile.deviceScaleFactor,
          isMobile: profile.isMobile, hasTouch: profile.hasTouch, serviceWorkers: 'block',
          locale: 'en-US', timezoneId: 'UTC',
        })
        try {
          for (const cache of ['cold', 'warm']) {
            const page = await context.newPage()
            page.setDefaultTimeout(18000)
            await page.addInitScript(init, { role: scenario.role, id: [profile.key, run, scenario.name, cache].join('-'), language })
            const session = await context.newCDPSession(page)
            await session.send('Network.enable')
            await session.send('Network.emulateNetworkConditions', {
              offline: false, latency: profile.latencyMs,
              downloadThroughput: profile.downKbps * 125, uploadThroughput: profile.upKbps * 125,
            })
            await session.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu })
            const errors = []
            page.on('pageerror', error => errors.push(error.message))
            try {
              await page.goto(origin + scenario.path, { waitUntil: 'domcontentloaded' })
              await scenario.ready(page)
              const initial = await snapshot(page)
              if (scenario.name === 'offer') {
                assert.equal(await page.locator('input[name$=".unitPrice"]').count(), 3)
                assert.equal(await page.evaluate(() => document.documentElement.dir), language === 'ar' ? 'rtl' : 'ltr')
                await firstOfferInput(page).focus()
                await page.keyboard.press('Tab')
                assert(await page.locator('input[name="items.0.notes"]').evaluate(el => el === document.activeElement),
                  'Keyboard focus must advance from the first price to its notes')
              }
              if (process.env.DEALZONE_SCREENSHOT_DIR && run === 1 && cache === 'cold') {
                await page.screenshot({ path: join(process.env.DEALZONE_SCREENSHOT_DIR, scenario.name + '-' + language + '-' + profile.key + '.png'), fullPage: true })
              }
              let followUp = null
              if (scenario.proceed) {
                const { start, label } = await scenario.proceed(page)
                followUp = { label, ...(await snapshot(page, start)) }
              }
              assert.deepEqual(errors, [], 'Page errors in ' + scenario.name)
              assert.equal(unexpected.size, 0, 'Unexpected API: ' + [...unexpected].join(', '))
              samples.push({ run, profile: profile.key, scenario: scenario.name, cache, initial, followUp })
            } catch (e) {
              throw new Error([scenario.name, profile.key, cache, run, page.url(), ...unexpected, ...errors].join(' | '), { cause: e })
            } finally {
              await page.close()
            }
          }
        } finally {
          await context.close()
        }
      }
      console.error('Finished repetition ' + run + ' for ' + profile.key + ' (' + samples.length + ' samples)')
    }
  }
  const evidence = {
    startedDateUtc, finishedDateUtc: new Date().toISOString(),
    browser: browser.version(), playwright: playwrightVersion, node: process.version,
    repetitions: n, language, profiles, scenarios: measuredScenarios.map(({ name, role, path }) => ({ name, role, path })),
    buildFingerprint: sha(JSON.stringify(manifest)), assets: manifest,
    stubResponses: [...apiEvidence].sort(([a], [b]) => a.localeCompare(b)).map(([endpoint, x]) => ({
      endpoint, requests: x.requests, rawBytes: [...x.rawBytes].sort((a, b) => a - b),
      gzipBytes: [...x.gzipBytes].sort((a, b) => a - b),
    })),
    samples,
  }
  await writeFile(output, JSON.stringify(evidence, null, 2) + '\n')
} finally {
  await browser?.close()
  await new Promise(done => server.close(done))
}
