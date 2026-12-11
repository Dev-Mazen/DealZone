import { describe, it, expect } from 'vitest'
import { suggestProductName, specRowsOf } from './productSpecs'

const fields = [
  { key: 'material', type: 'select', labelEn: 'Material', labelAr: 'الخامة', options: [{ value: 'cotton', labelEn: 'Cotton', labelAr: 'قطن' }] },
  { key: 'gsm', type: 'number', labelEn: 'GSM', labelAr: 'الوزن' },
  { key: 'colour', type: 'text', labelEn: 'Colour', labelAr: 'اللون' },
]

describe('suggestProductName', () => {
  it('builds the name from the sector noun and the filled values, in both languages', () => {
    const values = { material: 'cotton', gsm: '180' }
    expect(suggestProductName(fields, values, false, 'Fabric')).toBe('Fabric Cotton 180')
    expect(suggestProductName(fields, values, true, 'قماش')).toBe('قماش قطن 180')
  })
  it('suggests nothing when no value is filled', () => {
    expect(suggestProductName(fields, {}, false, 'Fabric')).toBe('')
    expect(suggestProductName(fields, { gsm: '  ' }, false, 'Fabric')).toBe('')
  })
})

describe('specRowsOf', () => {
  it('uses the template labels and option labels, never raw keys', () => {
    const rows = specRowsOf({ categoryId: 'c', specValues: { material: 'cotton' } }, [{ sectorId: 's', fields }], [{ id: 'c', parentCategoryId: 's' }, { id: 's' }], true)
    expect(rows).toEqual([{ key: 'material', label: 'الخامة', value: 'قطن' }])
  })
})
