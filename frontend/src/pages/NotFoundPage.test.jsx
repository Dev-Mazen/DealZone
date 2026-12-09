import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useUIStore } from '../store/uiStore'
import { useAuthStore } from '../store/authStore'
import NotFoundPage from './NotFoundPage'
import RouteMeta, { titleKeyFor } from '../components/common/RouteMeta'

// P2 T-10 / L-06: a wrong link shows a translated 404 page; the tab title follows page and language.
const texts = {
  ar: { title: 'الصفحة مش موجودة', home: 'روح للصفحة الرئيسية', dash: 'روح للوحة التحكم', rfqs: 'طلبات عروض الأسعار | DealZone' },
  en: { title: 'Page not found', home: 'Go to the home page', dash: 'Go to the dashboard', rfqs: 'Requests for quotation | DealZone' },
}

describe.each(['ar', 'en'])('NotFoundPage (%s)', (lang) => {
  const x = texts[lang]
  beforeEach(() => {
    useUIStore.setState({ language: lang })
    document.head.innerHTML = '<meta name="description" content="">'
  })

  it('links a visitor to the home page', () => {
    useAuthStore.setState({ isAuthenticated: false })
    render(<MemoryRouter><NotFoundPage /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: x.title })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: x.home })).toHaveAttribute('href', '/')
    expect(document.title).toBe(`${x.title} | DealZone`)
  })

  it('links a signed-in user to the dashboard', () => {
    useAuthStore.setState({ isAuthenticated: true })
    render(<MemoryRouter><NotFoundPage /></MemoryRouter>)
    expect(screen.getByRole('link', { name: x.dash })).toHaveAttribute('href', '/dashboard')
  })

  it('sets the page title and description by route', () => {
    render(<MemoryRouter initialEntries={['/rfqs/123']}><RouteMeta /></MemoryRouter>)
    expect(document.title).toBe(x.rfqs)
    expect(document.querySelector('meta[name="description"]').getAttribute('content')).toMatch(/DealZone/)
  })
})

describe('titleKeyFor', () => {
  it('picks the longest matching prefix', () => {
    expect(titleKeyFor('/rfqs/create')).toBe('title.rfqCreate')
    expect(titleKeyFor('/rfqs/abc')).toBe('title.rfqs')
    expect(titleKeyFor('/admin/verification/1')).toBe('title.admin')
    expect(titleKeyFor('/')).toBe('title.home')
    expect(titleKeyFor('/rfqsx')).toBe('title.home')
  })
})
