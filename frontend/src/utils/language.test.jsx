import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { getInitialLanguage } from './language'

describe('first-visit language (T-14)', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.unstubAllGlobals())

  it('is Arabic when nothing is saved, even if the browser is English', () => {
    vi.stubGlobal('navigator', { language: 'en-US', languages: ['en-US'] })
    expect(getInitialLanguage()).toBe('ar')
  })

  it("keeps the user's saved choice", () => {
    localStorage.setItem('dz_lang', 'en')
    expect(getInitialLanguage()).toBe('en')
    localStorage.setItem('dz_lang', 'ar')
    expect(getInitialLanguage()).toBe('ar')
  })

  it('ignores a corrupted saved value', () => {
    localStorage.setItem('dz_lang', 'fr')
    expect(getInitialLanguage()).toBe('ar')
  })

  it('index.html is Arabic and RTL before the app loads', () => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')
    expect(html).toMatch(/<html[^>]*lang="ar"[^>]*dir="rtl"/)
  })
})
