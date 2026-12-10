import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { authService } from '../../shared/api/services/authService'
import { useUIStore } from '../../store/uiStore'
import RegisterPage from './RegisterPage'

vi.mock('../../shared/api/services/authService', () => ({ authService: { register: vi.fn() } }))
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))

async function fill(user) {
  const set = (name, v) => user.type(document.querySelector(`input[name="${name}"]`), v)
  await set('fullName', 'Mona Samir')
  await set('email', 'mona@test.local')
  await set('phoneNumber', '01012345678')
  await set('password', 'Passw0rd!x')
  await set('confirmPassword', 'Passw0rd!x')
  const terms = document.querySelector('input[type="checkbox"]')
  if (terms) await user.click(terms)
}

describe.each([
  ['en', 'Raw Supplier', 'supplier'],
  ['ar', 'مورد خامات', 'supplier'],
])('RegisterPage account intent (%s)', (lang, supplierLabel, expected) => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    useUIStore.setState({ language: lang })
    authService.register.mockResolvedValue({})
  })

  it('sends the chosen buyer or supplier with the registration, so it is kept on the account', async () => {
    const user = userEvent.setup()
    render(<MemoryRouter><RegisterPage /></MemoryRouter>)
    await user.click(screen.getAllByRole('button', { name: new RegExp(supplierLabel) })[0])
    await fill(user)
    await user.click(document.querySelector('button[type="submit"]'))
    await waitFor(() => expect(authService.register).toHaveBeenCalled())
    expect(authService.register.mock.calls[0][0]).toMatchObject({ email: 'mona@test.local', accountIntent: expected })
  })

  it('sends buyer by default', async () => {
    const user = userEvent.setup()
    render(<MemoryRouter><RegisterPage /></MemoryRouter>)
    await fill(user)
    await user.click(document.querySelector('button[type="submit"]'))
    await waitFor(() => expect(authService.register).toHaveBeenCalled())
    expect(authService.register.mock.calls[0][0].accountIntent).toBe('buyer')
  })
})
