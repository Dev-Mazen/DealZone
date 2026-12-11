import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { catalogService } from '../../shared/api/services/catalogService'
import { useUIStore } from '../../store/uiStore'
import { translations } from '../../hooks/useTranslation'
import AboutPage from './AboutPage'

vi.mock('../../shared/api/services/catalogService', () => ({ catalogService: { getCategories: vi.fn(), getSectorTemplates: vi.fn() } }))
vi.mock('../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ isEnabled: () => true }), FEATURES: { PRODUCT_CATALOG: 'catalog' } }))
vi.mock('../../components/layout/Footer', () => ({ default: () => null }))
vi.mock('../../components/public/SiteImage', () => ({ default: () => null }))

const cat = (id, code, nameEn, nameAr, isOpen) => ({ id, code, nameEn, nameAr, isOpen, parentCategoryId: null, subCategories: [] })

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter><AboutPage /></MemoryRouter></QueryClientProvider>)
}

describe.each(['en', 'ar'])('About page sectors come from the sector table (%s)', (lang) => {
  const tr = (k) => translations[lang][k]
  const name = (en, ar) => (lang === 'ar' ? ar : en)
  beforeEach(() => {
    useUIStore.setState({ language: lang })
    catalogService.getSectorTemplates.mockResolvedValue([])
  })

  it('shows each sector with its own open / not-open-yet state', async () => {
    catalogService.getCategories.mockResolvedValue([
      cat('t', 'TEXTILES', 'Textiles', 'منسوجات', true),
      cat('m', 'METALS', 'Metals', 'معادن', false),
    ])
    mount()
    const textiles = (await screen.findByText(name('Textiles', 'منسوجات'))).parentElement
    expect(within(textiles).getByText(tr('about.openNow'))).toBeInTheDocument()
    const metals = screen.getByText(name('Metals', 'معادن')).parentElement
    expect(within(metals).getByText(tr('about.notOpenYet'))).toBeInTheDocument()
    // no hard-coded count or "starts with textiles" sentence
    expect(screen.getByText(tr('about.sectorsHeading'))).toBeInTheDocument()
  })

  it('follows the admin: a sector that is opened shows as open, a new sector appears, with no code change', async () => {
    catalogService.getCategories.mockResolvedValue([
      cat('t', 'TEXTILES', 'Textiles', 'منسوجات', true),
      cat('m', 'METALS', 'Metals', 'معادن', true),
      cat('x', 'PLASTICS', 'Plastics', 'بلاستيك', false),
    ])
    mount()
    const metals = (await screen.findByText(name('Metals', 'معادن'))).parentElement
    expect(within(metals).getByText(tr('about.openNow'))).toBeInTheDocument()
    const plastics = screen.getByText(name('Plastics', 'بلاستيك')).parentElement
    expect(within(plastics).getByText(tr('about.notOpenYet'))).toBeInTheDocument()
  })
})
