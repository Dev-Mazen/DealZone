import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { catalogService } from '../../shared/api/services/catalogService'
import { companyService } from '../../shared/api/services/companyService'
import { authService } from '../../shared/api/services/authService'
import { useUIStore } from '../../store/uiStore'
import CompanyOnboardingPage from './CompanyOnboardingPage'

vi.mock('../../shared/api/services/catalogService', () => ({ catalogService: { getCategories: vi.fn() } }))
vi.mock('../../shared/api/services/companyService', () => ({ companyService: { create: vi.fn() } }))
vi.mock('../../shared/api/services/authService', () => ({ authService: { me: vi.fn() } }))
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))
vi.mock('../../hooks/useGovernorates', () => ({
  useGovernorates: () => ({ options: [{ key: 'cairo', value: 'Cairo', label: 'Cairo' }], place: (x) => x }),
}))

const cats = [
  { id: 't', code: 'TEXTILES', nameAr: 'منسوجات', nameEn: 'Textiles', isOpen: true },
  { id: 'm', code: 'METALS', nameAr: 'معادن', nameEn: 'Metals', isOpen: false },
  { id: 'f', code: 'FOOD', nameAr: 'أغذية', nameEn: 'Food', isOpen: false },
]

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter><CompanyOnboardingPage /></MemoryRouter>
    </QueryClientProvider>
  )
}

async function fillRest(user, lang) {
  const byLabel = (re) => screen.getAllByLabelText(re)[0]
  const en = lang === 'en'
  await user.type(byLabel(en ? /legal name/i : /الاسم القانوني/), 'Nile Metals LLC')
  await user.type(byLabel(en ? /trade name/i : /الاسم التجاري/), 'Nile Metals')
  await user.selectOptions(document.querySelector('select'), 'Cairo')
  const textInputs = document.querySelectorAll('input[name="city"], input[name="addressLine1"], input[name="corporateEmail"], input[name="corporatePhone"]')
  const values = { city: 'Cairo', addressLine1: 'Industrial zone 5', corporateEmail: 'a@test.local', corporatePhone: '01012345678' }
  for (const el of textInputs) await user.type(el, values[el.name])
}

describe.each([
  ['en', 'Metals', 'Notify me when this sector opens'],
  ['ar', 'معادن', 'بلّغوني لما القطاع يفتح'],
])('CompanyOnboardingPage closed sectors (%s)', (lang, metals, consent) => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.setItem('dz_user_intent', 'supplier')
    useUIStore.setState({ language: lang })
    catalogService.getCategories.mockResolvedValue(cats)
    companyService.create.mockResolvedValue({ id: 'c1' })
    authService.me.mockResolvedValue({ id: 'u1' })
  })

  it('lists closed sectors with a coming-soon badge and they can be selected', async () => {
    const user = userEvent.setup()
    mount()
    const card = await screen.findByRole('radio', { name: new RegExp(metals) })
    expect(card).toHaveTextContent(lang === 'en' ? 'Coming soon' : 'قريباً')
    await user.click(card)
    expect(card).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByLabelText(new RegExp(consent))).not.toBeChecked()
  })

  it('does not ask for consent on an open sector', async () => {
    const user = userEvent.setup()
    mount()
    await user.click(await screen.findByRole('radio', { name: new RegExp(lang === 'en' ? 'Textiles' : 'منسوجات') }))
    expect(screen.queryByLabelText(new RegExp(consent))).not.toBeInTheDocument()
  })

  it('sends the sector id and the consent when registering in a closed sector', async () => {
    const user = userEvent.setup()
    mount()
    await user.click(await screen.findByRole('radio', { name: new RegExp(metals) }))
    await user.click(screen.getByLabelText(new RegExp(consent)))
    await fillRest(user, lang)
    await user.click(screen.getByRole('button', { name: lang === 'en' ? /proceed|save/i : /حفظ/ }))
    await waitFor(() => expect(companyService.create).toHaveBeenCalled())
    const payload = companyService.create.mock.calls[0][0]
    expect(payload).toMatchObject({ sectorId: 'm', industrySector: 'Metals', notifyOnSectorOpen: true, companyType: 'Supplier' })
  })

  it('sends no consent when the box stays unchecked', async () => {
    const user = userEvent.setup()
    mount()
    await user.click(await screen.findByRole('radio', { name: new RegExp(lang === 'en' ? 'Food' : 'أغذية') }))
    await fillRest(user, lang)
    await user.click(screen.getByRole('button', { name: lang === 'en' ? /proceed|save/i : /حفظ/ }))
    await waitFor(() => expect(companyService.create).toHaveBeenCalled())
    expect(companyService.create.mock.calls[0][0]).toMatchObject({ sectorId: 'f', notifyOnSectorOpen: false })
  })
})
