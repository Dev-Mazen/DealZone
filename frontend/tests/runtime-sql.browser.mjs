// Run only against the disposable SQL-backed host described in docs/RUNTIME_SQL_REPORT.md.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { writeFile } from 'node:fs/promises'

assert.equal(process.env.DEALZONE_SQL_SMOKE_TARGET, 'isolated-localdb', 'Set the target only after configuring the disposable test host.')
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.DEALZONE_PLAYWRIGHT || 'playwright')
const browser = await chromium.launch({ executablePath: process.env.DEALZONE_CHROME, headless: true })
const frontend = 'http://localhost:5173'
const results = []

try {
  for (const [role, language, width] of [
    ['buyer', 'en', 1366], ['supplier', 'en', 1366], ['admin', 'en', 1366],
    ['buyer', 'ar', 390], ['supplier', 'ar', 390], ['admin', 'ar', 390],
  ]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' })
    try {
      await context.route('**/*', route => ['localhost', '127.0.0.1', '[::1]'].includes(new URL(route.request().url()).hostname)
        ? route.continue() : route.abort())
      // Each context starts empty; preserve login tokens across full-page navigations.
      await context.addInitScript(lang => localStorage.setItem('dz_lang', lang), language)
      const page = await context.newPage()
      page.setDefaultTimeout(30000)
      const errors = []
      const failures = []
      page.on('pageerror', error => errors.push(error.message))
      page.on('response', response => {
        if (response.url().includes('localhost:5023/api/') && response.status() >= 500)
          failures.push({ path: new URL(response.url()).pathname, status: response.status() })
      })
      await page.goto(frontend + '/login')
      await page.locator('input[name=email]').fill(role === 'admin' ? 'admin@dealzone.eg' : `demo.${role}@dealzone.eg`)
      await page.locator('input[name=password]').fill('DealZone@2026')
      await page.locator('button[type=submit]').click()
      await page.waitForURL(role === 'admin' ? '**/admin/verification' : '**/dashboard')
      await page.locator('main h1').first().waitFor()
      const checks = ['real login and role destination']
      assert(await page.evaluate(() => Boolean(localStorage.getItem('dz_access'))))
      checks.push('access token stored')
      if (role !== 'admin') {
        for (const route of ['/rfqs', '/negotiations', '/deals']) {
          const apiPath = route === '/rfqs' ? (role === 'buyer' ? '/api/v1/rfqs/mine' : '/api/v1/rfqs')
            : route === '/deals' ? '/api/v1/deals/mine' : '/api/v1/negotiations/mine'
          const response = page.waitForResponse(value => new URL(value.url()).pathname === apiPath && value.status() === 200)
          await page.goto(frontend + route)
          await response
          await page.locator('main h1').first().waitFor()
          checks.push(route + ' rendered with successful API')
        }
      }
      if (role === 'buyer') {
        await page.goto(frontend + '/marketplace')
        await page.getByRole('button', { name: language === 'ar' ? 'شراء فوري' : 'Buy now', exact: true }).first().click()
        const dialog = page.getByRole('dialog')
        await dialog.locator('#dp-address').fill('Synthetic runtime delivery address, Cairo')
        const response = page.waitForResponse(value => value.request().method() === 'POST'
          && new URL(value.url()).pathname === '/api/v1/purchases/direct')
        await dialog.getByRole('button', { name: language === 'ar' ? 'تأكيد الشراء' : 'Confirm purchase', exact: true }).click()
        const purchase = await response
        assert(purchase.ok(), 'Purchase returned ' + purchase.status() + ': ' + await purchase.text())
        await page.waitForURL(/\/deals\/[0-9a-f-]+/)
        await page.locator('main h1').first().waitFor()
        checks.push('direct purchase wrote deal and opened detail')
      }
      assert.deepEqual(errors, [], 'Uncaught page errors')
      assert.deepEqual(failures, [], 'Unexpected API 5xx')
      checks.push('no uncaught page errors or API 5xx')
      results.push({ role, language, width, checks, passed: true })
      console.log(`PASS ${role}/${language}/${width}: ${checks.length} checks`)
    } finally {
      await context.close()
    }
  }
  await writeFile(process.env.DEALZONE_SQL_SMOKE_RESULTS, JSON.stringify({
    date: new Date().toISOString(), browser: browser.version(),
    database: 'new isolated LocalDB with synthetic seed data; existing Dev database unchanged',
    mockedApi: false, results,
  }, null, 2) + '\n')
} finally {
  await browser.close()
}
