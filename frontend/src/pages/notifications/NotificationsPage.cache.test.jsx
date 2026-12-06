import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import NotificationsPage from './NotificationsPage'
import { useUIStore } from '../../store/uiStore'

const notificationProbe = vi.hoisted(() => ({ getAll: vi.fn() }))
vi.mock('../../shared/api/services/notificationService', () => ({ notificationService: notificationProbe }))
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))

let client
beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
  notificationProbe.getAll.mockReset()
  useUIStore.setState({ language: 'en' })
})

afterEach(() => {
  client.clear()
  vi.restoreAllMocks()
})

describe('notification list cancellation', () => {
  it('passes query signals through the service and aborts the private list on cache clear', async () => {
    const signals = []
    notificationProbe.getAll.mockImplementation((params, { signal }) => {
      signals.push({ params, signal })
      if (params.isRead === undefined) return Promise.resolve({ items: [] })
      return new Promise(resolve => signal.addEventListener('abort', () => resolve({ items: [] }), { once: true }))
    })
    const user = userEvent.setup()
    render(<QueryClientProvider client={client}>
      <MemoryRouter><NotificationsPage /></MemoryRouter>
    </QueryClientProvider>)

    await waitFor(() => expect(notificationProbe.getAll).toHaveBeenCalledTimes(1))
    expect(signals[0].params).toEqual({ isRead: undefined, pageSize: 50 })
    expect(signals[0].signal.aborted).toBe(false)
    await user.click(await screen.findByRole('button', { name: 'Unread' }))
    await waitFor(() => expect(notificationProbe.getAll).toHaveBeenCalledTimes(2))
    expect(signals[1].params).toEqual({ isRead: false, pageSize: 50 })
    expect(signals[1].signal).toBeInstanceOf(AbortSignal)
    expect(signals[1].signal.aborted).toBe(false)
    await act(async () => client.clear())
    expect(signals[1].signal.aborted).toBe(true)
    expect(client.getQueryState(['notifications', 'unread'])).toBeUndefined()
  })
})
