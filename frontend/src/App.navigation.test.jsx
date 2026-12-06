import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { useAuthStore } from './store/authStore'
import { useUIStore } from './store/uiStore'
import { tokenStore } from './shared/api/axios'

vi.mock('./components/animations', () => ({
  PageTransition: ({ children }) => children,
}))
vi.mock('./components/common/Logo', () => ({ default: () => <span>Logo</span> }))
vi.mock('./shared/api/services/notificationService', () => ({
  notificationService: { getUnreadCount: vi.fn().mockResolvedValue({ unreadCount: 0 }) },
}))
vi.mock('./shared/api/services/authService', () => ({
  authService: { me: vi.fn(), refresh: vi.fn(), logout: vi.fn() },
}))
vi.mock('./pages/public/LandingPage', () => ({ default: () => <h1>Landing route marker</h1> }))
vi.mock('./pages/auth/LoginPage', () => ({ default: () => <h1>Login route marker</h1> }))
vi.mock('./pages/dashboard/DashboardPage', () => ({ default: () => <h1>Dashboard route marker</h1> }))
vi.mock('./pages/suppliers/SupplierDirectoryPage', () => ({ default: () => <h1>Supplier directory marker</h1> }))
vi.mock('./pages/admin/AdminVerificationPage', () => ({ default: () => <h1>Admin verification marker</h1> }))

const buyer = {
  id: 'buyer-user',
  fullName: 'Buyer User',
  email: 'buyer@example.test',
  isSystemAdmin: false,
  company: { id: 'buyer-company', companyType: 'Buyer', role: 'Owner', canPerformCommercialActivities: true },
}

const admin = {
  id: 'admin-user',
  fullName: 'Admin User',
  email: 'admin@example.test',
  isSystemAdmin: true,
  company: null,
}

function renderAt(path, user = null) {
  window.history.replaceState(null, '', path)
  useAuthStore.setState({ user, isAuthenticated: Boolean(user), isLoading: false })
  return render(<App />)
}

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  tokenStore.clearAll()
  localStorage.clear()
  useUIStore.setState({ language: 'en', sidebarCollapsed: false })
  document.documentElement.dir = 'ltr'
  document.documentElement.lang = 'en'
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('application route access', () => {
  it('redirects a visitor away from protected RFQs to the login route', async () => {
    renderAt('/rfqs')
    expect(await screen.findByRole('heading', { name: 'Login route marker' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Dashboard route marker' })).not.toBeInTheDocument()
  })

  it('redirects a company member away from the platform-admin area', async () => {
    renderAt('/admin/verification', buyer)
    expect(await screen.findByRole('heading', { name: 'Dashboard route marker' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Admin verification marker' })).not.toBeInTheDocument()
  })

  it('keeps a system administrator inside the requested admin route', async () => {
    renderAt('/admin/verification', admin)
    expect(await screen.findByRole('heading', { name: 'Admin verification marker' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Dashboard route marker' })).not.toBeInTheDocument()
  })

  it('exposes the authenticated sidebar menu state and restores focus after Escape', async () => {
    const user = userEvent.setup()
    renderAt('/dashboard', buyer)
    expect(await screen.findByRole('heading', { name: 'Dashboard route marker' })).toBeInTheDocument()
    const trigger = screen.getByRole('button', { name: 'Open menu' })
    expect(trigger).toHaveAttribute('aria-controls', 'app-sidebar')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByLabelText('Main navigation')).toHaveClass('hidden', 'md:block')

    await user.click(trigger)
    const dialog = await screen.findByRole('dialog', { name: 'Main navigation' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('link', { name: 'Dashboard', current: 'page' })).toBeInTheDocument()
    const links = [...dialog.querySelectorAll('a[href], button:not([disabled])')]
    links.at(-1).focus()
    await user.tab()
    expect(links[0]).toHaveFocus()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Main navigation' })).not.toBeInTheDocument())
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).toHaveFocus()
  })
})

describe('public mobile navigation', () => {
  it('keeps keyboard focus inside the open drawer and restores it after Escape', async () => {
    const user = userEvent.setup()
    renderAt('/')
    await screen.findByRole('heading', { name: 'Landing route marker' })
    const trigger = screen.getByRole('button', { name: 'Open menu' })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await user.click(trigger)

    const dialog = await screen.findByRole('dialog', { name: 'Navigation menu' })
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    const close = screen.getByRole('button', { name: 'Close menu' })
    expect(close).toHaveFocus()
    const focusable = [...dialog.querySelectorAll('a[href], button:not([disabled])')]
    const lastFocusable = focusable.at(-1)
    expect(lastFocusable).toBeTruthy()

    lastFocusable.focus()
    await user.tab()
    expect(close).toHaveFocus()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Navigation menu' })).not.toBeInTheDocument())
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).toHaveFocus()
  })

  it('closes after route selection and exposes the selected public route', async () => {
    const user = userEvent.setup()
    renderAt('/')
    await screen.findByRole('heading', { name: 'Landing route marker' })
    await user.click(screen.getByRole('button', { name: 'Open menu' }))
    const dialog = await screen.findByRole('dialog', { name: 'Navigation menu' })
    await user.click(within(dialog).getByRole('link', { name: 'Suppliers' }))
    expect(await screen.findByRole('heading', { name: 'Supplier directory marker' })).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Navigation menu' })).not.toBeInTheDocument())
    expect(screen.getByRole('link', { name: 'Suppliers', current: 'page' })).toBeInTheDocument()
  })
})
