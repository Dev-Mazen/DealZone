import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import axios from 'axios'
import api, { tokenStore } from '../../shared/api/axios'
import { useAuthStore } from '../../store/authStore'
import { useUIStore } from '../../store/uiStore'
import { useToastStore } from '../../hooks/useToast'
import { translations } from '../../hooks/useTranslation'
import { useRequireVerified } from '../../hooks/useRequireVerified'
import { VerificationPromptProvider } from './VerificationPrompt'
import VerificationStatusBanner, { bannerState } from './VerificationStatusBanner'
import DashboardPage from '../../pages/dashboard/DashboardPage'

vi.mock('../../shared/api/services/companyService', () => ({
  companyService: { getVerificationStatus: vi.fn() },
}))
vi.mock('../../hooks/useFeatureFlags', () => ({
  FEATURES: { PRODUCT_CATALOG: 'catalog', PRODUCT_NEGOTIATION: 'negotiation' },
  useFeatureFlags: () => ({ isEnabled: () => true }),
}))
vi.mock('../../hooks/useGovernorates', () => ({ useGovernorates: () => ({ place: (s) => s }) }))
vi.mock('../dashboard/ClosedSectorNotice', () => ({ default: () => null }))

import { companyService } from '../../shared/api/services/companyService'

const company = (over = {}) => ({ id: 'c1', companyType: 'Buyer', role: 'Owner', canPerformCommercialActivities: false, verificationStatus: 'Pending', ...over })
const signIn = (co) => useAuthStore.setState({ user: { id: 'u1', fullName: 'Test User', isSystemAdmin: false, company: co }, isAuthenticated: true, isLoading: false })

function Harness({ onAction = () => {} }) {
  const { guard } = useRequireVerified()
  return <button onClick={guard(onAction)}>do-action</button>
}

function renderApp(ui) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <VerificationPromptProvider>{ui}</VerificationPromptProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const LANGS = ['en', 'ar']

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  companyService.getVerificationStatus.mockResolvedValue({ companyVerificationStatus: 'UnderReview', verificationRoute: 'Documents' })
})
afterEach(() => {
  vi.restoreAllMocks()
  useToastStore.setState({ toasts: [] })
  useUIStore.setState({ language: 'en' })
  localStorage.clear()
})

describe.each(LANGS)('browse mode (%s)', (lang) => {
  const tr = (k) => translations[lang][k]
  beforeEach(() => {
    localStorage.setItem('dz_lang', lang)
    useUIStore.setState({ language: lang })
  })

  it('unverified: an action button opens the verification modal and does not run the action', () => {
    signIn(company())
    const action = vi.fn()
    renderApp(<Harness onAction={action} />)
    fireEvent.click(screen.getByText('do-action'))
    expect(action).not.toHaveBeenCalled()
    expect(screen.getByText(tr('unverifiedBrowse.modal.title'))).toBeInTheDocument()
    expect(screen.getByText(tr('unverifiedBrowse.modal.cta')).closest('a')).toHaveAttribute('href', '/onboarding/verification')
    fireEvent.click(screen.getAllByRole('button', { name: tr('common.close') }).at(-1))
    expect(screen.queryByText(tr('unverifiedBrowse.modal.title'))).not.toBeInTheDocument()
  })

  it('verified: the action runs and no modal opens', () => {
    signIn(company({ canPerformCommercialActivities: true, verificationStatus: 'Approved' }))
    const action = vi.fn()
    renderApp(<Harness onAction={action} />)
    fireEvent.click(screen.getByText('do-action'))
    expect(action).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(tr('unverifiedBrowse.modal.title'))).not.toBeInTheDocument()
  })

  it('a backend "company not approved" rejection opens the same modal, without an error toast', async () => {
    signIn(company())
    renderApp(<div />)
    const original = api.defaults.adapter
    api.defaults.adapter = async (config) => {
      throw new axios.AxiosError('Forbidden', 'ERR_BAD_REQUEST', config, null, {
        config, status: 403, statusText: 'Forbidden', headers: {},
        data: { status: 403, title: 'Forbidden', detail: 'Only verified…', code: 'company.notApproved' },
      })
    }
    tokenStore.clearAll()
    let caught
    await act(async () => { caught = await api.post('/rfqs', {}).catch((e) => e) })
    api.defaults.adapter = original
    expect(caught.verificationRequired).toBe(true)
    expect(caught.message).toBe(tr('company.notApproved'))
    await waitFor(() => expect(screen.getByText(tr('unverifiedBrowse.modal.title'))).toBeInTheDocument())
    useToastStore.getState().add(caught.message, 'error')
    expect(useToastStore.getState().toasts).toHaveLength(0)
  })

  it('a different 403 does not open the modal', async () => {
    signIn(company())
    renderApp(<div />)
    const original = api.defaults.adapter
    api.defaults.adapter = async (config) => {
      throw new axios.AxiosError('Forbidden', 'ERR_BAD_REQUEST', config, null, {
        config, status: 403, statusText: 'Forbidden', headers: {}, data: { status: 403, title: 'Forbidden' },
      })
    }
    await act(async () => { await api.post('/rfqs', {}).catch(() => {}) })
    api.defaults.adapter = original
    expect(screen.queryByText(tr('unverifiedBrowse.modal.title'))).not.toBeInTheDocument()
  })

  it.each([
    ['Pending', 'Documents', 'notSubmitted'],
    ['UnderReview', 'Documents', 'underReview'],
    ['UnderReview', 'FieldVisit', 'fieldVisit'],
    ['ChangesRequired', 'Documents', 'changes'],
    ['Rejected', 'Documents', 'rejected'],
  ])('banner shows the %s / %s state', async (status, route, state) => {
    expect(bannerState(status, route)).toBe(state)
    companyService.getVerificationStatus.mockResolvedValue({ companyVerificationStatus: status, verificationRoute: route })
    signIn(company({ verificationStatus: status }))
    renderApp(<VerificationStatusBanner />)
    await waitFor(() => expect(screen.getByTestId('verification-banner')).toHaveAttribute('data-state', state))
    expect(screen.getByText(tr(`unverifiedBrowse.banner.${state}.title`))).toBeInTheDocument()
    expect(screen.getByText(tr(`unverifiedBrowse.banner.${state}.cta`)).closest('a')).toHaveAttribute('href', '/onboarding/verification')
  })

  it('banner is hidden for a verified company', () => {
    signIn(company({ canPerformCommercialActivities: true, verificationStatus: 'Approved' }))
    renderApp(<VerificationStatusBanner />)
    expect(screen.queryByTestId('verification-banner')).not.toBeInTheDocument()
  })

  it('unverified user opens the dashboard in browse mode: no blocking card, no numbers, action opens the modal', () => {
    signIn(company())
    renderApp(<DashboardPage />)
    expect(screen.getByText(tr('unverifiedBrowse.empty.dashboard.title'))).toBeInTheDocument()
    expect(screen.queryByText(tr('dashboard.companyVerificationIsRequired'))).not.toBeInTheDocument()
    fireEvent.click(screen.getByText(tr('createRfq.newRfq')))
    expect(screen.getByText(tr('unverifiedBrowse.modal.title'))).toBeInTheDocument()
  })
})

describe('translation keys', () => {
  it('every browse-mode key exists in both languages', () => {
    const keys = Object.keys(translations.en).filter((k) => k.startsWith('unverifiedBrowse.')).concat('company.notApproved')
    expect(keys.length).toBeGreaterThan(25)
    for (const k of keys) {
      expect(translations.ar[k], `ar:${k}`).toBeTruthy()
      expect(translations.en[k], `en:${k}`).toBeTruthy()
    }
  })
})
