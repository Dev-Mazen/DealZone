import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { renderHook } from '@testing-library/react'
import { formatCurrency, formatDate, formatMonth, formatNumber, currencyLabel } from './format'
import { useFormat } from '../hooks/useFormat'
import { useUIStore } from '../store/uiStore'
import { useCurrencyStore } from '../store/currencyStore'

const ISO = '2026-12-09T10:00:00Z'

// P2 T-03 / T-04: one formatter. Arabic = Latin digits + Arabic month names + «ج.م»; English = "EGP" first.
describe('format (decision T-04 option a)', () => {
  it('Arabic uses Latin digits, Arabic month names and ج.م after the amount', () => {
    expect(formatCurrency(11000, 'ar')).toBe('11,000 ج.م')
    expect(formatNumber(1234567.5, 'ar')).toBe('1,234,567.5')
    const d = formatDate(ISO, 'ar')
    expect(d).toMatch(/ديسمبر/)
    expect(d).toMatch(/2026/)
    expect(d).not.toMatch(/[٠-٩]/)
  })

  it('English puts EGP before the amount', () => {
    expect(formatCurrency(11000, 'en')).toBe('EGP 11,000')
    expect(formatCurrency(10.5, 'en')).toBe('EGP 10.50')
    expect(formatDate(ISO, 'en')).toBe('Dec 9, 2026')
  })

  it('other currencies keep their ISO code; a missing value is a dash', () => {
    expect(currencyLabel('ar', 'USD')).toBe('USD')
    expect(formatCurrency(null, 'ar')).toBe('—')
  })

  describe.each([['ar', '11,000 ج.م', /ديسمبر/], ['en', 'EGP 11,000', /Dec/]])('useFormat (%s)', (lang, money, month) => {
    beforeEach(() => useUIStore.setState({ language: lang }))
    it('follows the UI language, and so do calls without a language', () => {
      const { result } = renderHook(() => useFormat())
      expect(result.current.currency(11000)).toBe(money)
      expect(result.current.date(ISO)).toMatch(month)
      expect(formatCurrency(11000)).toBe(money)
    })
  })
})

describe('formatMonth (T-08)', () => {
  it('writes the month name by language with Latin digits, read in UTC', () => {
    expect(formatMonth('2026-12-01T00:00:00+00:00', 'en')).toBe('Dec 2026')
    expect(formatMonth('2026-12-01T00:00:00+00:00', 'ar')).toMatch(/^ديسمبر 2026$/)
  })
})

describe('no formatting outside the single formatter', () => {
  const root = join(process.cwd(), 'src')
  const files = []
  const walk = (dir) => readdirSync(dir).forEach((f) => {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) walk(p)
    else if (/\.(js|jsx)$/.test(f) && !/\.test\./.test(f)) files.push(p)
  })
  walk(root)
  const allowed = new Set(['utils/format.js', 'hooks/useFormat.js', 'shared/api/axios.js'])
  const src = files
    .map((p) => [relative(root, p).split(sep).join('/'), readFileSync(p, 'utf8')])
    .filter(([rel]) => !allowed.has(rel))

  it('no toLocaleString / new Intl / ar-EG in components', () => {
    const bad = src.filter(([, s]) => /toLocale(String|DateString|TimeString)\(|new Intl\.|['"]ar-EG['"]/.test(s)).map(([r]) => r)
    expect(bad).toEqual([])
  })

  it('formatCurrency never gets the currency in the language slot', () => {
    const bad = src.filter(([, s]) => /formatCurrency\([^(),]*,\s*[\w.?]*currency\b/.test(s)).map(([r]) => r)
    expect(bad).toEqual([])
  })
})

// P2 D-08: the platform currency is a setting (Platform:Currency); 'EGP' is only the value before it loads.
describe('platform currency (D-08)', () => {
  afterEach(() => useCurrencyStore.getState().setCurrency('EGP'))

  it('amounts without their own currency follow the platform currency', () => {
    useCurrencyStore.getState().setCurrency('usd')
    expect(formatCurrency(100, 'en')).toBe('USD 100')
    expect(formatCurrency(100, 'ar')).toBe('100 USD')
  })

  it('an amount that carries its own currency keeps it', () => {
    useCurrencyStore.getState().setCurrency('USD')
    expect(formatCurrency(100, 'en', undefined, 'EGP')).toBe('EGP 100')
  })
})
