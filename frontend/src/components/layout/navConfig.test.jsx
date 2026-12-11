import { describe, it, expect } from 'vitest'
import { getNavSections, getActiveItemKey } from './navConfig'
import { FEATURES } from '../../hooks/useFeatureFlags'

const ALL_ON = {
  [FEATURES.PRODUCT_CATALOG]: true,
  [FEATURES.PRODUCT_NEGOTIATION]: true,
  [FEATURES.ADMIN_SHIPPING_PARTNERS]: true,
}

describe.each(['ar', 'en'])('sidebar active item (%s)', (lang) => {
  const isAr = lang === 'ar'
  const sectionsFor = (role) => getNavSections(role, isAr, ALL_ON)

  it.each(['supplier', 'dual'])('marks only the marketplace on /marketplace for %s', (role) => {
    expect(getActiveItemKey('/marketplace', sectionsFor(role))).toBe('marketplace')
  })

  it.each(['supplier', 'dual'])('marks only my-products on /catalog/my-products for %s', (role) => {
    expect(getActiveItemKey('/catalog/my-products', sectionsFor(role))).toBe('my-products')
  })

  it('keeps the marketplace active for other /catalog and /marketplace/:id pages', () => {
    expect(getActiveItemKey('/catalog/products/5', sectionsFor('buyer'))).toBe('marketplace')
    expect(getActiveItemKey('/marketplace/5', sectionsFor('buyer'))).toBe('marketplace')
  })

  it('marks deals on /deals/123 and negotiations on /negotiations/x', () => {
    expect(getActiveItemKey('/deals/123', sectionsFor('buyer'))).toBe('deals')
    expect(getActiveItemKey('/negotiations/x', sectionsFor('buyer'))).toBe('negotiations')
  })

  it('returns null when nothing matches', () => {
    expect(getActiveItemKey('/nowhere', sectionsFor('buyer'))).toBeNull()
  })

  it('gives negotiations and orders different icons', () => {
    const items = sectionsFor('buyer').flatMap((s) => s.items)
    const icon = (k) => items.find((i) => i.key === k).icon
    expect(icon('negotiations')).not.toBe(icon('deals'))
  })

  it('lists every admin route and the account section for every role', () => {
    const admin = sectionsFor('admin').flatMap((s) => s.items).map((i) => i.path)
    expect(admin).toEqual(expect.arrayContaining([
      '/admin/operations', '/admin/commission', '/admin/governorates', '/notifications', '/company',
    ]))
    for (const role of ['buyer', 'supplier', 'dual']) {
      const paths = sectionsFor(role).flatMap((s) => s.items).map((i) => i.path)
      expect(paths).toEqual(expect.arrayContaining(['/notifications', '/company']))
    }
  })

  it('hides catalog items when the flag is off', () => {
    const items = getNavSections('supplier', isAr, { ...ALL_ON, [FEATURES.PRODUCT_CATALOG]: false }).flatMap((s) => s.items)
    expect(items.find((i) => i.key === 'marketplace')).toBeUndefined()
    expect(items.find((i) => i.key === 'my-products')).toBeUndefined()
  })
})
