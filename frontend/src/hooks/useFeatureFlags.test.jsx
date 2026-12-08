import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { FEATURES, isFeatureEnabled } from './useFeatureFlags'
import { getNavSections, getPublicLinks } from '../components/layout/navConfig'
import FeatureRoute from '../components/common/FeatureRoute'

const featureProbe = vi.hoisted(() => ({ getFlags: vi.fn(), getIndustrySectors: vi.fn() }))
vi.mock('../shared/api/services/featureService', () => ({ featureService: featureProbe }))

const ALL_ON = { productCatalog: true, directPurchase: true, productNegotiation: true, offScopeSupplierSectors: false }
const ALL_OFF = { productCatalog: false, directPurchase: false, productNegotiation: false, offScopeSupplierSectors: false }

const navPaths = (roleKey, flags) =>
  getNavSections(roleKey, false, flags).flatMap((s) => s.items.map((i) => i.path))

describe('isFeatureEnabled', () => {
  it('is OFF for missing, unknown or non-true values', () => {
    expect(isFeatureEnabled(undefined, FEATURES.PRODUCT_CATALOG)).toBe(false)
    expect(isFeatureEnabled({}, FEATURES.PRODUCT_CATALOG)).toBe(false)
    expect(isFeatureEnabled({ productCatalog: 'true' }, FEATURES.PRODUCT_CATALOG)).toBe(false)
    expect(isFeatureEnabled({ productCatalog: true }, FEATURES.PRODUCT_CATALOG)).toBe(true)
  })

  it('turns off direct purchase and negotiation when the catalog is OFF', () => {
    const flags = { productCatalog: false, directPurchase: true, productNegotiation: true }
    expect(isFeatureEnabled(flags, FEATURES.DIRECT_PURCHASE)).toBe(false)
    expect(isFeatureEnabled(flags, FEATURES.PRODUCT_NEGOTIATION)).toBe(false)
  })
})

describe('navigation links follow the flags', () => {
  it('shows marketplace in public links only when the catalog is ON', () => {
    expect(getPublicLinks(false, ALL_ON).map((l) => l.path)).toContain('/marketplace')
    expect(getPublicLinks(false, ALL_OFF).map((l) => l.path)).not.toContain('/marketplace')
    expect(getPublicLinks(false, undefined).map((l) => l.path)).not.toContain('/marketplace')
  })

  it('hides catalog and negotiation links for buyers and suppliers when OFF', () => {
    for (const role of ['buyer', 'supplier']) {
      const on = navPaths(role, ALL_ON)
      const off = navPaths(role, ALL_OFF)
      expect(on.some((p) => p.startsWith('/negotiations'))).toBe(true)
      expect(off.some((p) => p.startsWith('/negotiations'))).toBe(false)
      expect(off.some((p) => p.startsWith('/marketplace') || p.startsWith('/catalog'))).toBe(false)
    }
  })

  it('hides negotiations alone when only that flag is OFF', () => {
    const paths = navPaths('buyer', { ...ALL_ON, productNegotiation: false })
    expect(paths.some((p) => p.startsWith('/negotiations'))).toBe(false)
    expect(paths).toContain('/marketplace')
  })
})

describe('FeatureRoute', () => {
  let client
  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    featureProbe.getFlags.mockReset()
  })
  afterEach(() => client.clear())

  const renderAt = () =>
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/marketplace']}>
          <Routes>
            <Route path="/" element={<h1>Home marker</h1>} />
            <Route
              path="/marketplace"
              element={<FeatureRoute feature={FEATURES.PRODUCT_CATALOG}><h1>Marketplace marker</h1></FeatureRoute>}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    )

  it('renders the page when the flag is ON', async () => {
    featureProbe.getFlags.mockResolvedValue(ALL_ON)
    renderAt()
    expect(await screen.findByText('Marketplace marker')).toBeInTheDocument()
  })

  it('redirects when the flag is OFF', async () => {
    featureProbe.getFlags.mockResolvedValue(ALL_OFF)
    renderAt()
    expect(await screen.findByText('Home marker')).toBeInTheDocument()
    expect(screen.queryByText('Marketplace marker')).not.toBeInTheDocument()
  })

  it('redirects when the flags request fails (missing = OFF)', async () => {
    featureProbe.getFlags.mockRejectedValue(new Error('network'))
    renderAt()
    // The hook retries once before giving up.
    await waitFor(() => expect(screen.getByText('Home marker')).toBeInTheDocument(), { timeout: 4000 })
  })
})
