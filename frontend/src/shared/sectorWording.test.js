import { describe, it, expect } from 'vitest'
import { Package, Shirt } from 'lucide-react'
import { getTranslation } from '../hooks/useTranslation'
import { sectorWordingOf, sectorIconOf } from './sectorWording'

const wording = { itemNounAr: 'قماش', itemNounEn: 'fabric', namePlaceholderAr: 'قماش جيرسيه', namePlaceholderEn: 'Jersey', icon: 'shirt' }

describe.each(['en', 'ar'])('sector wording (%s)', (lang) => {
  const t = (k) => getTranslation(k, lang)

  it('reads the item noun, placeholders and icon from the template wording in the page language', () => {
    const w = sectorWordingOf({ wording }, lang, t)
    expect(w.itemNoun).toBe(lang === 'ar' ? 'قماش' : 'fabric')
    expect(w.itemNounCap).toBe(lang === 'ar' ? 'قماش' : 'Fabric')
    expect(w.namePlaceholder).toBe(lang === 'ar' ? 'قماش جيرسيه' : 'Jersey')
    expect(w.icon).toBe(Shirt)
  })

  it('uses the neutral texts for a sector with no wording, or no text in this language', () => {
    for (const input of [undefined, {}, { wording: null }, { wording: { itemNounEn: lang === 'ar' ? 'x' : undefined, itemNounAr: lang === 'ar' ? undefined : 'x' } }]) {
      const w = sectorWordingOf(input, lang, t)
      expect(w.itemNoun).toBe(t('sectorWording.itemNoun'))
      expect(w.namePlaceholder).toBe(t('sectorWording.namePlaceholder'))
      expect(w.specsPlaceholder).toBe(t('sectorWording.specsPlaceholder'))
      expect(w.icon).toBe(Package)
    }
  })

  it('an unknown icon key falls back to the neutral icon', () => {
    expect(sectorIconOf('rocket')).toBe(Package)
  })
})
