import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { normalizeEgyptianMobile, getRegisterSchema, EGYPT_PHONE_REGEX } from './formSchemas'
import MissingPhoneBanner from '../../components/common/MissingPhoneBanner'
import { useAuthStore } from '../../store/authStore'
import { useUIStore } from '../../store/uiStore'
import { getTranslation } from '../../hooks/useTranslation'

describe('normalizeEgyptianMobile (same rule as backend)', () => {
  it.each([
    ['01012345678', '+201012345678'],
    ['01512345678', '+201512345678'],
    ['+201112345678', '+201112345678'],
    ['00201212345678', '+201212345678'],
    [' 010 1234-5678 ', '+201012345678'],
    ['٠١٠١٢٣٤٥٦٧٨', '+201012345678'],
  ])('%s -> %s', (input, expected) => {
    expect(normalizeEgyptianMobile(input)).toBe(expected)
  })

  it.each(['', null, '01312345678', '0101234567', '1012345678', '+2001012345678', '0223456789', '+966512345678'])(
    'rejects %s',
    (input) => {
      expect(normalizeEgyptianMobile(input)).toBeNull()
    }
  )

  it('regex accepts only the documented forms', () => {
    expect(EGYPT_PHONE_REGEX.test('01012345678')).toBe(true)
    expect(EGYPT_PHONE_REGEX.test('1012345678')).toBe(false)
  })
})

describe('register schema', () => {
  const base = { fullName: 'Ahmed Ali', email: 'a@b.test', password: 'Str0ng!Pass', confirmPassword: 'Str0ng!Pass' }

  it('requires the mobile number', () => {
    const r = getRegisterSchema(false).safeParse({ ...base, phoneNumber: '' })
    expect(r.success).toBe(false)
    expect(r.error.issues.some((i) => i.path[0] === 'phoneNumber')).toBe(true)
  })

  it('sends the normalized number', () => {
    const r = getRegisterSchema(true).safeParse({ ...base, phoneNumber: '010 1234 5678' })
    expect(r.success).toBe(true)
    expect(r.data.phoneNumber).toBe('+201012345678')
  })

  it('messages come from i18n and never say the number is verified', () => {
    for (const lang of ['en', 'ar']) {
      for (const key of ['phone.invalid', 'phone.required', 'phone.hint', 'phone.missingBanner']) {
        const text = getTranslation(key, lang)
        expect(text).not.toBe(key)
        expect(text.toLowerCase()).not.toMatch(/verif|موثق|متوثق|تم التحقق/)
      }
    }
  })
})

describe('MissingPhoneBanner', () => {
  beforeEach(() => useUIStore.setState({ language: 'en' }))

  const mount = (path = '/dashboard') =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <MissingPhoneBanner />
      </MemoryRouter>
    )

  it('asks old accounts without a mobile to add it, linking to the profile', () => {
    useAuthStore.setState({ user: { id: 'u1', phoneNumber: null } })
    mount()
    expect(screen.getByRole('status')).toHaveTextContent(/mobile number/i)
    expect(screen.getByRole('link', { name: /Add mobile number/i })).toHaveAttribute('href', '/profile')
  })

  it('is hidden when the account has a mobile', () => {
    useAuthStore.setState({ user: { id: 'u1', phoneNumber: '+201012345678' } })
    mount()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('is hidden on the profile page itself', () => {
    useAuthStore.setState({ user: { id: 'u1', phoneNumber: null } })
    mount('/profile')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
