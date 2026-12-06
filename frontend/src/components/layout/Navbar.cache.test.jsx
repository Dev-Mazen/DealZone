import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import Navbar from './Navbar'
import { useAuthStore } from '../../store/authStore'
import { useUIStore } from '../../store/uiStore'

const notificationProbe = vi.hoisted(() => ({ getUnreadCount: vi.fn() }))
vi.mock('../../shared/api/services/notificationService', () => ({ notificationService: notificationProbe }))
vi.mock('../common/Logo', () => ({ default: () => <span>Logo</span> }))

const user = {
  id: 'buyer-user', fullName: 'Buyer User', email: 'buyer@example.test', isSystemAdmin: false,
  company: { id: 'buyer-company', companyType: 'Buyer', role: 'Owner', canPerformCommercialActivities: true },
}

let client
beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
  notificationProbe.getUnreadCount.mockReset()
  useAuthStore.setState({ user, isAuthenticated: true, isLoading: false })
  useUIStore.setState({ language: 'en' })
  localStorage.clear()
})

afterEach(() => {
  client.clear()
  useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: false })
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('notification query cancellation', () => {
  it('forwards React Query abort and discards an in-flight private notification count', async () => {
    let resolveRequest
    notificationProbe.getUnreadCount.mockImplementation(({ signal }) => new Promise(resolve => {
      resolveRequest = resolve
      signal.addEventListener('abort', () => resolve({ unreadCount: 5 }), { once: true })
    }))
    render(<QueryClientProvider client={client}>
      <MemoryRouter><Navbar onMenuClick={() => {}} mobileOpen={false} /></MemoryRouter>
    </QueryClientProvider>)

    await waitFor(() => expect(notificationProbe.getUnreadCount).toHaveBeenCalledOnce())
    const [{ signal }] = notificationProbe.getUnreadCount.mock.calls[0]
    expect(signal).toBeInstanceOf(AbortSignal)
    expect(signal.aborted).toBe(false)

    await act(async () => client.clear())
    expect(signal.aborted).toBe(true)
    expect(client.getQueryState(['notifications', 'unread-count'])).toBeUndefined()
    resolveRequest?.({ unreadCount: 99 })
    expect(client.getQueryData(['notifications', 'unread-count'])).toBeUndefined()
  })
})
