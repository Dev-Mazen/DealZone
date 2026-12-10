import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useUIStore } from '../../store/uiStore'
import { translations } from '../../hooks/useTranslation'
import { adminService } from '../../shared/api/services/adminService'
import FieldVisitPanel, { FIELD_VISIT_POINTS } from './FieldVisitPanel'
import VerificationLevelBadge from './VerificationLevelBadge'
import SupplierProfileFacts from '../company/SupplierProfileFacts'

vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))
vi.mock('../../shared/api/services/adminService', () => ({
  adminService: {
    getFieldVisit: vi.fn(),
    recordFieldVisitCheck: vi.fn(),
    uploadFieldVisitPhoto: vi.fn(),
    completeFieldVisit: vi.fn(),
    getFieldVisitPhoto: vi.fn(),
  },
}))

const visit = (over = {}) => ({
  id: 'v1', companyId: 'c1', status: 'InProgress', startedAtUtc: '2026-12-01T10:00:00Z', completedAtUtc: null,
  hasPhoto: false, latitude: null, longitude: null, checks: [], missingPoints: FIELD_VISIT_POINTS, verificationLevel: 'None', ...over,
})
const show = (type = 'Supplier', profileYears) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <FieldVisitPanel companyId="c1" companyType={type} profileYears={profileYears} />
    </QueryClientProvider>
  )

describe.each(['ar', 'en'])('Item 14 verification UI in %s', (lang) => {
  const tr = (k) => translations[lang][k]
  beforeEach(() => { cleanup(); vi.clearAllMocks(); useUIStore.setState({ language: lang }) })

  it('lists the 6 points, warns not to record the ID, and cannot complete while points are missing', async () => {
    adminService.getFieldVisit.mockResolvedValue(visit())
    show()
    for (const p of FIELD_VISIT_POINTS) expect(await screen.findByText(tr(`fieldVisit.point.${p}`))).toBeInTheDocument()
    expect(screen.getByText(tr('fieldVisit.ownerIdNote'))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: tr('fieldVisit.complete') })).toBeDisabled()
    // The owner's ID point has no text input at all: nothing to type an ID number into.
    expect(within(screen.getByTestId('fv-OwnerIdentity')).queryByRole('textbox')).toBeNull()
  })

  it('saves the owner ID point with no value, and the invoices answer', async () => {
    adminService.getFieldVisit.mockResolvedValue(visit())
    adminService.recordFieldVisitCheck.mockResolvedValue(visit({
      checks: [{ point: 'OwnerIdentity', passed: true, value: null, checkedAtUtc: '2026-12-01T10:00:00Z', checkedByName: 'Admin Mona' }],
    }))
    show()
    const owner = await screen.findByTestId('fv-OwnerIdentity')
    fireEvent.click(within(owner).getByRole('button', { name: tr('fieldVisit.save') }))
    await waitFor(() => expect(adminService.recordFieldVisitCheck).toHaveBeenCalledWith('c1', { point: 'OwnerIdentity', passed: true }))
    expect(await screen.findByText(new RegExp('Admin Mona'))).toBeInTheDocument()

    const inv = screen.getByTestId('fv-Invoices')
    fireEvent.click(within(inv).getByLabelText(tr('profile.facts.no')))
    fireEvent.click(within(inv).getByRole('button', { name: tr('fieldVisit.save') }))
    await waitFor(() => expect(adminService.recordFieldVisitCheck).toHaveBeenLastCalledWith('c1', { point: 'Invoices', passed: true, issuesInvoices: false }))
  })

  it('completes when nothing is missing', async () => {
    adminService.getFieldVisit.mockResolvedValue(visit({ missingPoints: [], hasPhoto: true }))
    adminService.completeFieldVisit.mockResolvedValue(visit({ status: 'Completed', missingPoints: [], verificationLevel: 'FieldVerified' }))
    show()
    const btn = await screen.findByRole('button', { name: tr('fieldVisit.complete') })
    await waitFor(() => expect(btn).toBeEnabled())
    fireEvent.click(btn)
    await waitFor(() => expect(adminService.completeFieldVisit).toHaveBeenCalledWith('c1'))
    expect(await screen.findByText(tr('fieldVisit.status.Completed'))).toBeInTheDocument()
  })

  it('pre-fills years active from the sign-up answer; the admin can just save to confirm', async () => {
    adminService.getFieldVisit.mockResolvedValue(visit())
    adminService.recordFieldVisitCheck.mockResolvedValue(visit())
    show('Supplier', 7)
    const row = await screen.findByTestId('fv-YearsActive')
    expect(within(row).getByRole('spinbutton')).toHaveValue(7)
    expect(within(row).getByText(tr('fieldVisit.yearsPrefilled'))).toBeInTheDocument()
    fireEvent.click(within(row).getByRole('button', { name: tr('fieldVisit.save') }))
    await waitFor(() => expect(adminService.recordFieldVisitCheck).toHaveBeenCalledWith('c1', { point: 'YearsActive', passed: true, value: '7' }))
  })

  it('shows the source next to the invoices value', () => {
    render(<SupplierProfileFacts profile={{ issuesInvoices: true, issuesInvoicesSource: 'TaxCard' }} />)
    expect(screen.getByText(tr('profile.facts.withSource').replace('{value}', tr('profile.facts.yes')).replace('{source}', tr('profile.facts.source.TaxCard')))).toBeInTheDocument()
  })

  it('buyers get the same 6-point checklist', async () => {
    show('Buyer')
    await waitFor(() => expect(adminService.getFieldVisit).toHaveBeenCalledWith('c1'))
    for (const p of FIELD_VISIT_POINTS) expect(await screen.findByTestId(`fv-${p}`)).toBeInTheDocument()
  })

  it('badge shows the level, and the profile facts show MOQ, invoices and years active', () => {
    render(<VerificationLevelBadge level="FieldVerified" showDetail />)
    expect(screen.getByText(tr('verification.level.FieldVerified'))).toBeInTheDocument()
    expect(screen.getByText(tr('verification.level.FieldVerified.detail'))).toBeInTheDocument()
    cleanup()
    render(<SupplierProfileFacts profile={{ minimumOrder: '500 m', issuesInvoices: false, yearsActive: 12 }} />)
    expect(screen.getByText('500 m')).toBeInTheDocument()
    expect(screen.getByText(tr('profile.facts.no'))).toBeInTheDocument()
    expect(screen.getByText(tr('profile.facts.years').replace('{count}', '12'))).toBeInTheDocument()
    cleanup()
    render(<SupplierProfileFacts profile={{}} />)
    expect(screen.getAllByText(tr('profile.facts.notStated'))).toHaveLength(3)
  })
})
