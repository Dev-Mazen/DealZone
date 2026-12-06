import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import App from './App'
import { useAuthStore } from './store/authStore'
import { tokenStore } from './shared/api/axios'

const probe = vi.hoisted(() => ({ client: null }))
vi.mock('./pages/auth/LoginPage', async () => {
  const { useQueryClient } = await import('@tanstack/react-query')
  return { default: function LoginProbe() {
    probe.client = useQueryClient()
    return <p>Session probe</p>
  } }
})
vi.mock('./components/layout/AppLayout', async () => {
  const { Outlet } = await import('react-router-dom')
  const Layout = () => <Outlet />
  return { default: Layout, PublicLayout: Layout }
})

beforeEach(async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  tokenStore.clearAll()
  localStorage.clear()
  window.history.replaceState(null, '', '/login')
  useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: false })
  render(<App />)
  await screen.findByText('Session probe')
  probe.client.clear()
})
afterEach(() => {
  probe.client.clear()
  vi.restoreAllMocks()
})

it('clears private query data and the current user on actual session expiry', async () => {
  probe.client.setQueryData(['company', 'members'], [{ userId: 'private-user' }])
  await act(async () => {
    useAuthStore.getState().setUser({ id: 'fixture-user' })
    window.dispatchEvent(new CustomEvent('auth:session-expired'))
  })
  expect(probe.client.getQueryData(['company', 'members'])).toBeUndefined()
  expect(useAuthStore.getState().user).toBeNull()
  expect(useAuthStore.getState().isAuthenticated).toBe(false)
})

it.each([[403, 1], [503, 3]])('uses actual App query defaults for status %s (%s attempts)', async (status, attempts) => {
  const queryFn = vi.fn().mockRejectedValue({ status })
  await expect(probe.client.fetchQuery({ queryKey: ['status', status], queryFn, retryDelay: 0 })).rejects.toEqual({ status })
  expect(queryFn).toHaveBeenCalledTimes(attempts)
  expect(probe.client.getDefaultOptions().queries).toMatchObject({ staleTime: 60000, refetchOnWindowFocus: false })
})

it('does not retry mutations under actual App defaults', async () => {
  const mutationFn = vi.fn().mockRejectedValue(new Error('Unavailable'))
  const mutation = probe.client.getMutationCache().build(probe.client, { mutationFn })
  await expect(mutation.execute({ clientRequestId: 'fixed-id' })).rejects.toThrow('Unavailable')
  expect(mutationFn).toHaveBeenCalledTimes(1)
})
