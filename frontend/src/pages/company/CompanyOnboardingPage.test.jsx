import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { catalogService } from '../../shared/api/services/catalogService'
import { companyService } from '../../shared/api/services/companyService'
import { authService } from '../../shared/api/services/authService'
import { useUIStore } from '../../store/uiStore'
import { useAuthStore } from '../../store/authStore'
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
  await user.type(byLabel(en ? /company name/i : /اسم الشركة/), 'Nile Metals')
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
    useAuthStore.setState({ user: null })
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

describe.each([
  ['en', 'Supplier', 'Do you issue invoices?', 'Under 1 year', '10+ years', 'Yes', /legal name/i, /company name/i],
  ['ar', 'Supplier', 'بتصدّر فواتير؟', 'أقل من سنة', 'أكتر من ١٠ سنين', 'أيوه', /الاسم القانوني/, /اسم الشركة/],
])('CompanyOnboardingPage simplified sign-up (%s)', (lang, _t, invoicesLabel, lt1, y10, yes, legalRe, nameRe) => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    useUIStore.setState({ language: lang })
    catalogService.getCategories.mockResolvedValue(cats)
    companyService.create.mockResolvedValue({ id: 'c1' })
    authService.me.mockResolvedValue({ id: 'u1' })
  })

  const chooseTextiles = async (user) =>
    user.click(await screen.findByRole('radio', { name: new RegExp(lang === 'en' ? 'Textiles' : 'منسوجات') }))
  const finish = (user) => user.click(screen.getByRole('button', { name: lang === 'en' ? /proceed|save/i : /حفظ/ }))

  it('prefills email and phone from the account and takes the intent from it', async () => {
    useAuthStore.setState({ user: { id: 'u1', email: 'owner@test.local', phoneNumber: '01012345678', accountIntent: 'Supplier' } })
    mount()
    await screen.findByRole('radio', { name: new RegExp(lang === 'en' ? 'Textiles' : 'منسوجات') })
    expect(document.querySelector('input[name="corporateEmail"]')).toHaveValue('owner@test.local')
    expect(document.querySelector('input[name="corporatePhone"]')).toHaveValue('01012345678')
    expect(screen.getByTestId('supplier-quick-profile')).toBeInTheDocument()
  })

  it('shows one required company name and an optional legal name', async () => {
    mount()
    await screen.findByRole('radio', { name: new RegExp(lang === 'en' ? 'Textiles' : 'منسوجات') })
    expect(screen.getAllByLabelText(nameRe)[0]).toBeRequired()
    expect(screen.getAllByLabelText(legalRe)[0]).not.toBeRequired()
  })

  it('registers a buyer with no legal name and no supplier fields', async () => {
    const user = userEvent.setup()
    useAuthStore.setState({ user: { id: 'u1', email: 'b@test.local', phoneNumber: '01012345678', accountIntent: 'Buyer' } })
    mount()
    expect(screen.queryByTestId('supplier-quick-profile')).not.toBeInTheDocument()
    await chooseTextiles(user)
    await user.type(screen.getAllByLabelText(nameRe)[0], 'Nile Buyer')
    await user.selectOptions(document.querySelector('select'), 'Cairo')
    await user.type(document.querySelector('input[name="city"]'), 'Cairo')
    await user.type(document.querySelector('input[name="addressLine1"]'), 'Industrial zone 5')
    await finish(user)
    await waitFor(() => expect(companyService.create).toHaveBeenCalled())
    const payload = companyService.create.mock.calls[0][0]
    expect(payload).toMatchObject({ tradeName: 'Nile Buyer', legalName: null, companyType: 'Buyer', corporateEmail: 'b@test.local' })
    expect(payload).not.toHaveProperty('issuesInvoices')
    expect(payload).not.toHaveProperty('establishedYear')
  })

  it('sends the supplier answers mapped to the company fields', async () => {
    const user = userEvent.setup()
    useAuthStore.setState({ user: { id: 'u1', email: 's@test.local', phoneNumber: '01012345678', accountIntent: 'Supplier' } })
    mount()
    await chooseTextiles(user)
    await user.type(screen.getAllByLabelText(nameRe)[0], 'Nile Textiles')
    await user.selectOptions(document.querySelector('select'), 'Cairo')
    await user.type(document.querySelector('input[name="city"]'), 'Cairo')
    await user.type(document.querySelector('input[name="addressLine1"]'), 'Industrial zone 5')
    await user.type(document.querySelector('#supplier-min-order'), '500 m')
    expect(screen.queryByRole('group', { name: invoicesLabel })).not.toBeInTheDocument()
    expect(document.querySelector('input[name="taxIdNumber"]')).toBeNull()
    expect(document.querySelector('input[name="commercialRegistrationNumber"]')).toBeNull()
    await user.click(screen.getByRole('button', { name: y10 }))
    expect(screen.getByRole('button', { name: y10 })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: lt1 })).toHaveAttribute('aria-pressed', 'false')
    await finish(user)
    await waitFor(() => expect(companyService.create).toHaveBeenCalled())
    const payload = companyService.create.mock.calls[0][0]
    expect(payload).toMatchObject({ companyType: 'Supplier', minimumOrder: '500 m', establishedYear: new Date().getFullYear() - 10 })
    expect(payload).not.toHaveProperty('yearsActive')
    expect(payload).not.toHaveProperty('issuesInvoices')
    expect(payload).not.toHaveProperty('taxIdNumber')
    expect(payload).not.toHaveProperty('commercialRegistrationNumber')
  })

  it('falls back to the stored intent for older accounts', async () => {
    localStorage.setItem('dz_user_intent', 'supplier')
    useAuthStore.setState({ user: { id: 'u1', email: 'o@test.local' } })
    mount()
    expect(await screen.findByTestId('supplier-quick-profile')).toBeInTheDocument()
  })
})
