import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { getPricing } from '../../components/catalog/ProductCard'

// Youssef's decision: no "Request a quote" on marketplace cards; "Negotiate" only on negotiable products.
describe('marketplace card actions', () => {
  it('only negotiable products can be negotiated', () => {
    expect(getPricing({ unitPrice: 100, pricingMode: 2 }).isNegotiable).toBe(true)
    expect(getPricing({ unitPrice: 100, pricingMode: 'Negotiable' }).isNegotiable).toBe(true)
    expect(getPricing({ unitPrice: 100, pricingMode: 1 }).isNegotiable).toBe(false)
    expect(getPricing({ unitPrice: 100, pricingMode: 'Fixed' }).isNegotiable).toBe(false)
    expect(getPricing({ unitPrice: 0 }).isNegotiable).toBe(false)
  })

  it('neither the page nor the card has a "Request a quote" button, and negotiate is gated on isNegotiable', () => {
    const page = readFileSync(join(process.cwd(), 'src/pages/marketplace/MarketplacePage.jsx'), 'utf8')
    const card = readFileSync(join(process.cwd(), 'src/components/catalog/ProductCard.jsx'), 'utf8')
    for (const src of [page, card]) expect(src).not.toContain('marketplace.requestQuote')
    expect(card).toMatch(/onNegotiate && isNegotiable/)
  })
})
