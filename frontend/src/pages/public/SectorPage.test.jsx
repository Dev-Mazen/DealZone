import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { catalogService } from '../../shared/api/services/catalogService'
import { useUIStore } from '../../store/uiStore'
import { translations } from '../../hooks/useTranslation'
import SectorPage from './SectorPage'

vi.mock('../../shared/api/services/catalogService', () => ({ catalogService: { getCategories: vi.fn() } }))

const cats = [
  { id: 't', code: 'TEXTILES', nameAr: 'منسوجات', nameEn: 'Textiles', isOpen: true },
  { id: 'm', code: 'METALS', nameAr: 'معادن', nameEn: 'Metals', isOpen: false },
]

function mount(path) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes><Route path="/sectors/:code" element={<SectorPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe.each(['en', 'ar'])('SectorPage (%s)', (lang) => {
  const tr = (k, p = {}) => Object.entries(p).reduce((s, [a, v]) => s.replace(`{${a}}`, v), translations[lang][k])
  beforeEach(() => {
    localStorage.clear()
    useUIStore.setState({ language: lang })
    catalogService.getCategories.mockResolvedValue(cats)
  })

  it('a closed sector says what is coming and offers register-as-buyer / supplier, with no form', async () => {
    mount('/sectors/metals')
    const name = lang === 'ar' ? 'معادن' : 'Metals'
    expect(await screen.findByTestId('sector-page')).toBeInTheDocument()
    expect(screen.getByText(tr('sectorPage.lead', { sector: name }))).toBeInTheDocument()
    expect(screen.getByText(tr('sector.comingSoon'))).toBeInTheDocument()
    expect(screen.getByText(tr('sectorPage.whatsComing'))).toBeInTheDocument()
    expect(screen.getByRole('link', { name: tr('sectorPage.registerBuyer') })).toHaveAttribute('href', '/register?type=buyer')
    expect(screen.getByRole('link', { name: tr('sectorPage.registerSupplier') })).toHaveAttribute('href', '/register?type=supplier')
    // nothing is collected before an account exists
    expect(document.querySelector('form, input, textarea')).toBeNull()
  })

  it('remembers the chosen sector on this device only, so the company form can preselect it', async () => {
    mount('/sectors/METALS')
    const link = await screen.findByRole('link', { name: tr('sectorPage.registerSupplier') })
    link.addEventListener('click', (e) => e.preventDefault())
    link.click()
    expect(localStorage.getItem('dz_sector_intent')).toBe('METALS')
    expect(localStorage.getItem('dz_user_intent')).toBe('supplier')
  })

  it('an open sector shows browse links instead of registration', async () => {
    mount('/sectors/TEXTILES')
    expect(await screen.findByRole('link', { name: tr('sectorPage.browseSuppliers') })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: tr('sectorPage.registerBuyer') })).toBeNull()
  })

  it('an unknown sector says so', async () => {
    mount('/sectors/nope')
    expect(await screen.findByText(tr('sectorPage.notFound'))).toBeInTheDocument()
  })
})
