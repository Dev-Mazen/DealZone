import { Layers, Package, Shirt, Wheat } from 'lucide-react'

/**
 * Sector wording comes from the sector template (data), never from the sector code.
 * A sector with no wording (or no text in the current language) gets the neutral i18n texts.
 */
export const SECTOR_ICONS = { shirt: Shirt, layers: Layers, wheat: Wheat, package: Package }

/** The icon a sector template names (`wording.icon`); any other value falls back to a neutral package icon. */
export const sectorIconOf = (iconKey) => SECTOR_ICONS[String(iconKey || '').toLowerCase()] || Package

const capitalize = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s)

/**
 * { itemNoun, itemNounCap, namePlaceholder, specsPlaceholder, icon } for a sector template (or a sector's raw `wording`).
 * `t` is the translate function; `language` is 'ar' or 'en'.
 */
export function sectorWordingOf(templateOrWording, language, t) {
  const w = templateOrWording?.wording ?? templateOrWording ?? {}
  const ar = language === 'ar'
  const pick = (a, e, fallbackKey) => ((ar ? a : e) || '').trim() || t(fallbackKey)
  const itemNoun = pick(w.itemNounAr, w.itemNounEn, 'sectorWording.itemNoun')
  return {
    itemNoun,
    itemNounCap: capitalize(itemNoun),
    namePlaceholder: pick(w.namePlaceholderAr, w.namePlaceholderEn, 'sectorWording.namePlaceholder'),
    specsPlaceholder: pick(w.specsPlaceholderAr, w.specsPlaceholderEn, 'sectorWording.specsPlaceholder'),
    icon: sectorIconOf(w.icon),
  }
}
