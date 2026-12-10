import { describe, expect, it, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { matchGovernorate, useGovernorates } from './useGovernorates'

const probe = vi.hoisted(() => ({ getGovernorates: vi.fn() }))
vi.mock('../shared/api/services/referenceService', () => ({ referenceService: probe }))

const LIST = [
  { code: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', countryCode: 'EG', isActive: true, sortOrder: 10 },
  { code: 'alexandria', nameAr: 'الإسكندرية', nameEn: 'Alexandria', countryCode: 'EG', isActive: true, sortOrder: 30 },
  { code: 'kafr_el_sheikh', nameAr: 'كفر الشيخ', nameEn: 'Kafr El Sheikh', countryCode: 'EG', isActive: true, sortOrder: 220 },
]

const wrapper = ({ children }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
)

describe('matchGovernorate', () => {
  it('maps codes, Arabic/English names and old spellings, and nothing else', () => {
    expect(matchGovernorate(LIST, 'cairo').code).toBe('cairo')
    expect(matchGovernorate(LIST, ' القاهره ').code).toBe('cairo') // taa marbuta variant
    expect(matchGovernorate(LIST, 'الاسكندرية').code).toBe('alexandria') // no hamza
    expect(matchGovernorate(LIST, 'kafr el-sheikh').code).toBe('kafr_el_sheikh')
    expect(matchGovernorate(LIST, 'Paris')).toBeNull()
    expect(matchGovernorate(LIST, '')).toBeNull()
  })
})

describe.each([
  ['ar', true],
  ['en', false],
])('useGovernorates in %s', (_lang, isAr) => {
  beforeEach(() => probe.getGovernorates.mockResolvedValue(LIST))

  it('reads the list from the API and labels it in the current language', async () => {
    const { result } = renderHook(() => useGovernorates(isAr), { wrapper })
    await waitFor(() => expect(result.current.options).toHaveLength(3))
    expect(probe.getGovernorates).toHaveBeenCalled()
    const cairo = result.current.options.find((o) => o.code === 'cairo')
    expect(cairo.label).toBe(isAr ? 'القاهرة' : 'Cairo')
    expect(cairo.value).toBe('Cairo') // stored value keeps the existing text format
    expect(result.current.label('القاهرة')).toBe(isAr ? 'القاهرة' : 'Cairo')
    expect(result.current.normalize('Alexandria')).toBe('Alexandria')
    expect(result.current.label('Unknown place')).toBe('Unknown place')
    // "City, Governorate" text stored in either language follows the page language; the city is kept; duplicates collapse
    expect(result.current.place('Giza, Cairo')).toBe(isAr ? 'Giza، القاهرة' : 'Giza, Cairo')
    expect(result.current.place('القاهرة, Cairo')).toBe(isAr ? 'القاهرة' : 'Cairo')
  })
})
