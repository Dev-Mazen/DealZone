// Run against a local Vite server with Playwright installed separately.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.DEALZONE_PLAYWRIGHT || 'playwright')
const browser = await chromium.launch({ executablePath: process.env.DEALZONE_CHROME })
const url = process.env.DEALZONE_FRONTEND || 'http://127.0.0.1:5187'
const key = '/api/v1/avatars/11111111-1111-4111-8111-111111111111'
const brokenKey = '/api/v1/avatars/22222222-2222-4222-8222-222222222222'
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+Xbr0AAAAASUVORK5CYII=', 'base64')

try {
  for (const [language, width] of [['en', 1280], ['ar', 390]]) {
    const page = await browser.newPage({ viewport: { width, height: 860 } })
    let writes = 0
    let profile = { id: 'owner', fullName: 'Avatar Owner', email: 'owner@example.test', avatarUrl: null, isSystemAdmin: false }
    await page.addInitScript((lang) => {
      localStorage.setItem('dz_lang', lang)
      localStorage.setItem('dz_access', 'local-test-access')
      localStorage.setItem('dz_refresh', 'local-test-refresh')
    }, language)
    await page.route('**/api/v1/**', async (route) => {
      const path = new URL(route.request().url()).pathname
      if (route.request().method() === 'OPTIONS') {
        return route.fulfill({ headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, status: 204 })
      }
      const headers = { 'access-control-allow-origin': '*' }
      if (path === key) return route.fulfill({ headers, contentType: 'image/png', body: png })
      if (path === brokenKey) return route.fulfill({ headers, status: 404 })
      if (path.endsWith('/auth/profile/avatar')) {
        const body = route.request().postData()
        assert.match(body, /name="fullName"/)
        if (writes === 0) assert.match(body, /filename="test.png"/)
        else assert.match(body, /name="removeAvatar"\r\n\r\ntrue/)
        profile = { ...profile, avatarUrl: writes++ === 0 ? key : null }
      }
      return route.fulfill({ headers, json: path.includes('/auth/') ? profile : { count: 0 } })
    })

    const english = language === 'en'
    await page.goto(url + '/profile')
    const main = page.locator('main')
    const edit = page.getByRole('button', { name: english ? /Edit Profile/i : /تعديل/ })
    await edit.waitFor()
    await main.getByText('AO', { exact: true }).waitFor()
    await edit.click()
    const form = page.locator('form')
    const save = form.getByRole('button', { name: english ? 'Save Changes' : 'حفظ التعديلات' })
    await form.locator('input[type=file]').setInputFiles({ name: 'test.png', mimeType: 'image/png', buffer: png })
    await form.locator('img[src^="blob:"]').waitFor()
    assert.equal(writes, 0)
    assert.equal(await page.evaluate(() => document.documentElement.dir), english ? 'ltr' : 'rtl')
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await save.click()
    await edit.waitFor()
    await main.locator('img[src*="/avatars/"]').waitFor()
    await page.waitForFunction(() => [...document.images].filter(img => img.src.includes('/api/v1/avatars/')).some(img => img.naturalWidth && !img.classList.contains('opacity-0')))
    assert.ok(await page.locator('header img[src*="/avatars/"], aside img[src*="/avatars/"]').count() > 0)

    profile = { ...profile, avatarUrl: brokenKey }
    const failedImage = page.waitForResponse((response) => response.url().endsWith(brokenKey) && response.status() === 404)
    await page.reload()
    await failedImage
    await edit.waitFor()
    await main.locator('img[src*="/avatars/"]').waitFor({ state: 'detached' })
    await main.getByText('AO', { exact: true }).waitFor()
    await edit.click()
    await form.getByRole('button', { name: english ? 'Remove picture' : 'إزالة الصورة' }).click()
    await save.click()
    await edit.waitFor()
    assert.equal(writes, 2)
    assert.equal(await page.locator('img[src*="/avatars/"]').count(), 0)
    await page.close()
    console.log(`Avatar browser flow passed: ${language}, ${width}px`)
  }
} finally {
  await browser.close()
}
