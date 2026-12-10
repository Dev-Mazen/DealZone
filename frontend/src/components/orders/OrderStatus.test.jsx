import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { useUIStore } from '../../store/uiStore'
import { translations } from '../../hooks/useTranslation'
import { ORDER_STATUSES, orderStatusLabel, orderEventLabel } from '../../utils/orderStatus'
import { statusMeta } from '../../utils/statusLabels'
import OrderStatusBadge from './OrderStatusBadge'
import OrderTimeline from './OrderTimeline'

const LANGS = ['ar', 'en']

const deal = {
  status: 'Confirmed',
  buyerCompanyName: 'Buyer Co',
  supplierCompanyName: 'Supplier Co',
  confirmedByBuyer: true,
  confirmedBySupplier: false,
  statusHistory: [
    { fromStatus: null, toStatus: 'Confirmed', actor: 'Buyer', note: 'order.created', changedAtUtc: '2026-12-01T10:00:00Z' },
    { fromStatus: 'Confirmed', toStatus: 'Confirmed', actor: 'Buyer', note: 'po.confirmedByBuyer', changedAtUtc: '2026-12-01T11:00:00Z' },
  ],
}

describe.each(LANGS)('order statuses in %s', (lang) => {
  beforeEach(() => {
    cleanup()
    useUIStore.setState({ language: lang })
  })

  it('every status has a translated name (never the raw enum key)', () => {
    for (const s of ORDER_STATUSES) {
      const label = orderStatusLabel(s, lang)
      expect(translations[lang][`orderStatus.${s}`]).toBeTruthy()
      expect(label).not.toBe(`orderStatus.${s}`)
    }
  })

  it('statusMeta("deal") uses the same name as the badge, so every page shows the same text', () => {
    for (const s of ORDER_STATUSES) {
      expect(statusMeta('deal', s, lang === 'ar').label).toBe(orderStatusLabel(s, lang))
    }
  })

  it('OrderStatusBadge renders the translated name', () => {
    render(<OrderStatusBadge status="DepositPaid" />)
    expect(screen.getByText(translations[lang]['orderStatus.DepositPaid'])).toBeInTheDocument()
  })

  it('OrderTimeline shows steps, PO confirmation per party and history in the right direction', () => {
    const { container } = render(<OrderTimeline deal={deal} />)
    expect(container.firstChild.getAttribute('dir')).toBe(lang === 'ar' ? 'rtl' : 'ltr')
    expect(screen.getByText(translations[lang]['order.po.confirmed'])).toBeInTheDocument()
    expect(screen.getByText(translations[lang]['order.po.pending'])).toBeInTheDocument()
    expect(screen.getByText(`· ${translations[lang]['orderEvent.po.confirmedByBuyer']}`)).toBeInTheDocument()
    expect(container.querySelector('[aria-current="step"]').textContent).toContain(translations[lang]['orderStatus.Confirmed'])
  })

  it('migrated and admin history notes get a translated label; unknown notes are hidden', () => {
    expect(orderEventLabel('migrated:2', lang)).toBe(translations[lang]['orderEvent.migrated'])
    expect(orderEventLabel('admin:moved by ops', lang)).toBe(translations[lang]['orderEvent.admin.change'])
    expect(orderEventLabel('something.unknown', lang)).toBeNull()
  })
})

describe("numeric order status from admin endpoints", () => {
  it.each(LANGS)("shows the translated label for a numeric status in %s, never a raw key", (lang) => {
    expect(orderStatusLabel(30, lang)).toBe(translations[lang]["orderStatus.Confirmed"])
    expect(orderStatusLabel(70, lang)).toBe(translations[lang]["orderStatus.Rated"])
    expect(orderStatusLabel(90, lang)).toBe(translations[lang]["orderStatus.Cancelled"])
  })
})
