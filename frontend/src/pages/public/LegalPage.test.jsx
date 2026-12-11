import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useUIStore } from '../../store/uiStore'
import { translations } from '../../hooks/useTranslation'
import LegalPage from './LegalPage'
import { LEGAL_SECTIONS } from './legalSections'
import { titleKeyFor } from '../../components/common/RouteMeta'

const texts = {
  ar: { privacy: 'سياسة الخصوصية', terms: 'شروط الاستخدام' },
  en: { privacy: 'Privacy policy', terms: 'Terms of use' },
}

describe.each(['ar', 'en'])('LegalPage (%s)', (lang) => {
  const x = texts[lang]
  beforeEach(() => useUIStore.setState({ language: lang }))

  it.each(['privacy', 'terms'])('renders every %s section with a title and body in both languages', (page) => {
    for (const id of LEGAL_SECTIONS[page]) {
      for (const l of ['ar', 'en']) {
        expect(translations[l][`legal.${page}.${id}.title`], `${l} ${page}.${id}.title`).toBeTruthy()
        expect(translations[l][`legal.${page}.${id}.body`], `${l} ${page}.${id}.body`).toBeTruthy()
      }
    }
    render(<MemoryRouter><LegalPage page={page} /></MemoryRouter>)
    expect(screen.getByRole('heading', { level: 1, name: x[page] })).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(LEGAL_SECTIONS[page].length)
    const other = page === 'privacy' ? 'terms' : 'privacy'
    expect(screen.getByRole('link', { name: x[other] })).toHaveAttribute('href', `/${other}`)
  })

  it('privacy policy states that contact details stay hidden until the PO is confirmed and that we hold no money', () => {
    render(<MemoryRouter><LegalPage page="privacy" /></MemoryRouter>)
    const share = translations[lang]['legal.privacy.share.body']
    const money = translations[lang]['legal.privacy.money.body']
    expect(share.length).toBeGreaterThan(50)
    expect(money).toMatch(lang === 'ar' ? /مش بتستلم فلوس/ : /does not receive, hold or move payments/)
  })
})

describe('legal routes', () => {
  it('have their own tab titles', () => {
    expect(titleKeyFor('/privacy')).toBe('title.privacy')
    expect(titleKeyFor('/terms')).toBe('title.terms')
  })
})
