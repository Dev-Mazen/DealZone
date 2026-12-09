import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { orderEstimate } from './usePublicSettings'

// P2 L-08: the VAT rate comes from the API (PricingSettings:VatRate), never a UI constant.
describe('orderEstimate', () => {
  it('uses the rate it is given', () => {
    expect(orderEstimate(10, 100, 0.14)).toEqual({ subtotal: 1000, vat: 140, total: 1140 })
    expect(orderEstimate(10, 100, 0.1)).toEqual({ subtotal: 1000, vat: 100, total: 1100 })
    expect(orderEstimate(10, 100, 0)).toEqual({ subtotal: 1000, vat: 0, total: 1000 })
  })

  it('shows no tax or total while the rate is unknown', () => {
    expect(orderEstimate(10, 100, undefined)).toEqual({ subtotal: 1000, vat: null, total: null })
  })

  it('the direct-order modal has no hard-coded VAT rate', () => {
    const src = readFileSync(join(process.cwd(), 'src/components/catalog/DirectPurchaseModal.jsx'), 'utf8')
    expect(src).not.toMatch(/0\.14|VAT_RATE/)
  })
})
