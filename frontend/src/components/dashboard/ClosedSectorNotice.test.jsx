import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { catalogService } from '../../shared/api/services/catalogService'
import { useUIStore } from '../../store/uiStore'
import ClosedSectorNotice from './ClosedSectorNotice'

vi.mock('../../shared/api/services/catalogService', () => ({ catalogService: { getCategories: vi.fn() } }))

const cats = [
  { id: 't', code: 'TEXTILES', nameAr: 'منسوجات', nameEn: 'Textiles', isOpen: true },
  { id: 'm', code: 'METALS', nameAr: 'معادن', nameEn: 'Metals', isOpen: false },
]

function mount(company) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter><ClosedSectorNotice company={company} /></MemoryRouter></QueryClientProvider>)
}

describe.each([
  ['en', "This sector will open soon, and we'll tell you as soon as it opens.", 'This sector will open soon. Your company is saved with us.', 'Coming soon'],
  ['ar', 'القطاع ده هيفتح قريباً، وهنبلّغك أول ما يفتح.', 'القطاع ده هيفتح قريباً. شركتك محفوظة عندنا.', 'قريباً'],
])('ClosedSectorNotice (%s)', (lang, withConsent, withoutConsent, soon) => {
  beforeEach(() => {
    useUIStore.setState({ language: lang })
    catalogService.getCategories.mockResolvedValue(cats)
  })

  it('promises a notification only when consent was given', async () => {
    mount({ sectorId: 'm', notifyOnSectorOpen: true })
    expect(await screen.findByText(withConsent)).toBeInTheDocument()
    expect(screen.getByText(new RegExp(`· ${soon}`))).toBeInTheDocument()
  })

  it('without consent it only says the company is saved', async () => {
    mount({ sectorId: 'm', notifyOnSectorOpen: false })
    expect(await screen.findByText(withoutConsent)).toBeInTheDocument()
    expect(screen.queryByText(withConsent)).not.toBeInTheDocument()
  })

  it('tells a supplier what to do now (profile, verification, products hidden until opening)', async () => {
    mount({ sectorId: 'm', notifyOnSectorOpen: true, companyType: 'Supplier' })
    expect(await screen.findByTestId('closed-sector-supplier-todo')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: lang === 'en' ? 'My products' : 'منتجاتي' })).toHaveAttribute('href', '/catalog/my-products')
    expect(screen.getByRole('link', { name: lang === 'en' ? 'Verification' : 'التوثيق' })).toHaveAttribute('href', '/onboarding/verification')
    expect(screen.queryByTestId('closed-sector-buyer-todo')).not.toBeInTheDocument()
  })

  it('tells a buyer the request is saved and not sent to suppliers yet', async () => {
    mount({ sectorId: 'm', notifyOnSectorOpen: false, companyType: 'Buyer' })
    expect(await screen.findByTestId('closed-sector-buyer-todo')).toBeInTheDocument()
    expect(screen.queryByTestId('closed-sector-supplier-todo')).not.toBeInTheDocument()
  })

  it('shows nothing for an open sector or a company without a sector', async () => {
    mount({ sectorId: 't', notifyOnSectorOpen: false })
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByTestId('closed-sector-notice')).not.toBeInTheDocument()
  })
})
