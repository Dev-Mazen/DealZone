// Real-build route and navigation smoke checks use only local synthetic API responses.
import assert from 'node:assert/strict'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { extname, relative, resolve } from 'node:path'

const [, , buildPath, outputPath] = process.argv
assert(buildPath && outputPath, 'Usage: node p3-03-navigation.browser.mjs BUILD OUTPUT_JSON')
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.DEALZONE_PLAYWRIGHT || 'playwright')
const root = resolve(buildPath)
const files = new Map()
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' }
for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue
  const absolute = resolve(entry.parentPath, entry.name)
  const rel = relative(root, absolute)
  assert(!rel.startsWith('..'), 'Build file escaped build directory')
  files.set('/' + rel.split('\\').join('/'), await readFile(absolute))
}
assert(files.has('/index.html'), 'Build is missing index.html')

const buyer = {
  id: 'buyer-user', fullName: 'Browser Buyer', email: 'buyer@example.test', isEmailConfirmed: true, isSystemAdmin: false,
  company: { id: 'buyer-company', legalName: 'Fixture Buyer', companyType: 'Buyer', role: 'Owner', canPerformCommercialActivities: true },
}
const admin = { id: 'admin-user', fullName: 'Browser Admin', email: 'admin@example.test', isEmailConfirmed: true, isSystemAdmin: true, company: null }
const apiRequests = []
const server = createServer((req, res) => {
  if (req.method === 'POST') {
    const path = new URL(req.url, 'http://127.0.0.1').pathname
    if (path === '/api/v1/auth/refresh') {
      req.resume()
      req.on('end', () => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ accessToken: 'access-buyer-token', refreshToken: 'refresh-buyer-token' })))
      return
    }
    if (path === '/api/v1/auth/logout') {
      req.resume()
      req.on('end', () => res.writeHead(200, { 'Content-Type': 'application/json' }).end('{}'))
      return
    }
    return res.writeHead(403).end()
  }
  if (req.method !== 'GET') return res.writeHead(403).end()
  const path = new URL(req.url, 'http://127.0.0.1').pathname
  if (path.startsWith('/api/v1/')) {
    apiRequests.push({ path, authorization: req.headers.authorization || '' })
    const bearer = req.headers.authorization || ''
    const body = path === '/api/v1/auth/me' ? (bearer.endsWith('admin-token') ? admin : buyer)
      : path === '/api/v1/notifications/unread-count' ? { unreadCount: 0 }
        : path === '/api/v1/admin/verification/pending' ? [] : {}
    return res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(body))
  }
  const bytes = files.get(path) || (!path.split('/').at(-1).includes('.') ? files.get('/index.html') : null)
  if (!bytes) return res.writeHead(404).end()
  return res.writeHead(200, { 'Content-Type': mime[extname(path)] || 'text/html', 'Cache-Control': 'no-store' }).end(bytes)
})
await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
const origin = 'http://127.0.0.1:' + server.address().port
const checks = []
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.DEALZONE_CHROME, headless: true, args: ['--disable-background-networking'] })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
  try {
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
    const page = await context.newPage()
    const pageErrors = []
    page.on('pageerror', error => pageErrors.push(error.message))

    // A guest opening a private route lands on login; Arabic direction and drawer state follow language selection.
    await page.goto(origin + '/rfqs')
    await page.getByRole('heading', { name: 'Welcome back' }).waitFor()
    assert.equal(new URL(page.url()).pathname, '/login')
    await page.getByRole('button', { name: 'التحويل إلى العربية' }).click()
    await page.waitForFunction(() => document.documentElement.dir === 'rtl' && document.documentElement.lang === 'ar')
    assert.equal(await page.getByRole('heading', { name: 'مرحباً بعودتك' }).count(), 1)
    const publicTrigger = page.getByRole('button', { name: 'فتح القائمة' })
    await publicTrigger.click()
    const publicDrawer = page.getByRole('dialog', { name: 'قائمة التنقل' })
    await publicDrawer.waitFor()
    assert.equal(await publicTrigger.getAttribute('aria-expanded'), 'true')
    const close = publicDrawer.getByRole('button', { name: 'إغلاق القائمة' })
    assert.equal(await close.evaluate(el => document.activeElement === el), true)
    await close.press('Escape')
    await publicDrawer.waitFor({ state: 'detached' })
    assert.equal(await publicTrigger.getAttribute('aria-expanded'), 'false')
    assert.equal(await publicTrigger.evaluate(el => document.activeElement === el), true)
    checks.push('guest protected-route redirect; Arabic RTL and public mobile drawer keyboard open/close')
    assert.deepEqual(pageErrors, [])
  } finally { await context.close() }

  const memberContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
  try {
    await memberContext.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
    const page = await memberContext.newPage()
    const pageErrors = []
    page.on('pageerror', error => pageErrors.push(error.message))
    await page.addInitScript(() => { localStorage.setItem('dz_access', 'access-buyer-token'); localStorage.setItem('dz_refresh', 'refresh-buyer-token') })
    await page.goto(origin + '/admin/verification')
    await page.waitForURL('**/dashboard')
    await page.getByRole('heading', { name: 'Welcome back, Browser Buyer' }).waitFor()
    assert.equal(await page.getByRole('heading', { name: 'Admin Control Portal & Analytics' }).count(), 0)
    const menu = page.locator('button[aria-controls="app-sidebar"]')
    const buttonInfo = await page.locator('button').evaluateAll(elements => elements.map(element => ({ name: element.getAttribute('aria-label'), controls: element.getAttribute('aria-controls'), text: element.innerText })))
    assert.equal(await menu.count(), 1, JSON.stringify(buttonInfo))
    assert.equal(await menu.getAttribute('aria-label'), 'Open menu')
    await menu.click()
    const sidebar = page.getByRole('dialog', { name: 'Main navigation' })
    await sidebar.waitFor()
    assert.equal(await menu.getAttribute('aria-expanded'), 'true')
    assert.equal(await menu.getAttribute('aria-controls'), 'app-sidebar')
    assert.equal(await page.getByRole('link', { name: 'Dashboard', current: 'page' }).count(), 1)
    const sidebarFocusCount = await sidebar.evaluate(el => {
      const focusable = [...el.querySelectorAll('a[href],button:not([disabled])')]
        .filter(element => getComputedStyle(element).display !== 'none')
      focusable.at(-1).focus()
      return focusable.length
    })
    assert(sidebarFocusCount > 1)
    await page.keyboard.press('Tab')
    assert.equal(await sidebar.evaluate(el => {
      const first = [...el.querySelectorAll('a[href],button:not([disabled])')]
        .filter(element => getComputedStyle(element).display !== 'none')[0]
      return document.activeElement === first
    }), true)
    await page.keyboard.press('Escape')
    await sidebar.waitFor({ state: 'detached' })
    assert.equal(await menu.getAttribute('aria-expanded'), 'false')
    assert.equal(await menu.evaluate(el => document.activeElement === el), true)
    assert(apiRequests.some(x => x.path === '/api/v1/auth/me' && x.authorization.endsWith('buyer-token')))
    assert.deepEqual(pageErrors, [])
    checks.push('authenticated buyer denied admin UI, redirected to dashboard and operated mobile sidebar')
  } finally { await memberContext.close() }

  const adminContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  try {
    await adminContext.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
    const page = await adminContext.newPage()
    const pageErrors = []
    page.on('pageerror', error => pageErrors.push(error.message))
    await page.addInitScript(() => { localStorage.setItem('dz_access', 'access-admin-token'); localStorage.setItem('dz_refresh', 'refresh-admin-token') })
    await page.goto(origin + '/admin/verification')
    await page.waitForTimeout(1500)
    const adminHeaderCount = await page.getByRole('heading', { name: 'Admin Control Portal & Analytics' }).count()
    assert.equal(adminHeaderCount, 1, JSON.stringify({ url: page.url(), body: await page.locator('body').innerText(), requests: apiRequests, errors: pageErrors }))
    assert.equal(new URL(page.url()).pathname, '/admin/verification')
    await page.getByRole('main').getByRole('link', { name: 'Verification Queue', current: 'page' }).waitFor()
    assert(apiRequests.some(x => x.path === '/api/v1/auth/me' && x.authorization.endsWith('admin-token')))
    assert.deepEqual(pageErrors, [])
    checks.push('system administrator retained the requested admin route')
  } finally { await adminContext.close() }

  await writeFile(outputPath, JSON.stringify({ inspectedAt: new Date().toISOString(), build: root, syntheticApiRequests: apiRequests.length, checks, result: 'passed' }, null, 2))
  console.log(JSON.stringify({ syntheticApiRequests: apiRequests.length, checks, result: 'passed' }, null, 2))
} finally {
  await browser?.close()
  await new Promise(resolveClose => server.close(resolveClose))
}
