import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { useUIStore } from '../../store/uiStore'
import { translations, getTranslation } from '../../hooks/useTranslation'
import DealContactCard, { whatsAppLink } from './DealContactCard'

vi.mock('../../hooks/useGovernorates', () => ({ useGovernorates: () => ({ options: [], label: (v) => v }) }))

const party = (over) => ({ companyName: 'X', governorate: 'Cairo', city: 'Nasr City', mobile: null, whatsAppNumber: null, address: null, ...over })
const unlocked = {
  purchaseOrderNumber: 'DZ-0007', unlocked: true,
  buyer: party({ companyName: 'Buyer Co', mobile: '+201011111111', whatsAppNumber: '201011111111', address: '12 Makram Ebeid' }),
  supplier: party({ companyName: 'Supplier Co', mobile: '+201022222222', whatsAppNumber: '201022222222', address: 'Hall 4', legalName: 'Supplier Co for Trading LLC' }),
}
const locked = { purchaseOrderNumber: 'DZ-0007', unlocked: false, buyer: party({ companyName: 'Buyer Co' }), supplier: party({ companyName: 'Supplier Co' }) }

describe('whatsAppLink', () => {
  it('builds a plain wa.me link with the encoded message, and nothing without a number', () => {
    expect(whatsAppLink('201022222222', 'PO DZ-0007')).toBe('https://wa.me/201022222222?text=PO%20DZ-0007')
    expect(whatsAppLink(null, 'x')).toBeNull()
    expect(whatsAppLink('123', 'x')).toBeNull()
  })
})

describe.each(['ar', 'en'])('DealContactCard in %s', (lang) => {
  const tr = (k) => translations[lang][k]
  beforeEach(() => { cleanup(); useUIStore.setState({ language: lang }) })

  it('buyer sees the supplier mobile, address and a WhatsApp link with the PO number in their language', () => {
    render(<DealContactCard contacts={unlocked} dealNumber="DEAL-1" viewer="buyer" />)
    expect(screen.getByText('+201022222222')).toBeInTheDocument()
    expect(screen.getByText('Hall 4')).toBeInTheDocument()
    expect(screen.getByText('Supplier Co for Trading LLC')).toBeInTheDocument() // legal name after confirmation
    expect(screen.queryByText('+201011111111')).toBeNull() // shows the other party only
    const link = screen.getByText(tr('contact.whatsapp.button')).closest('a')
    const expected = getTranslation('contact.whatsapp.message', lang).replace('{number}', 'DZ-0007')
    expect(link.getAttribute('href')).toBe(`https://wa.me/201022222222?text=${encodeURIComponent(expected)}`)
    expect(link.getAttribute('rel')).toContain('noopener')
  })

  it('before confirmation shows the lock note and no WhatsApp button', () => {
    render(<DealContactCard contacts={locked} dealNumber="DEAL-1" viewer="supplier" />)
    expect(screen.getByText(tr('contact.locked'))).toBeInTheDocument()
    expect(screen.queryByText(tr('contact.whatsapp.button'))).toBeNull()
    expect(screen.getByText('Buyer Co')).toBeInTheDocument()
    expect(screen.queryByText(tr('company.legalName') + ':', { exact: false })).toBeNull()
  })

  it('admin sees both parties', () => {
    render(<DealContactCard contacts={unlocked} dealNumber="DEAL-1" viewer="admin" />)
    expect(screen.getByText('+201011111111')).toBeInTheDocument()
    expect(screen.getByText('+201022222222')).toBeInTheDocument()
    expect(screen.getAllByText(tr('contact.whatsapp.button'))).toHaveLength(2)
  })
})
