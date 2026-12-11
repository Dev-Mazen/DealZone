// Spec values of a marketplace product, shown with the labels of its sector template (never raw keys or values).

/** The sector (root category) a category belongs to. */
export function sectorIdOfCategory(categories, categoryId) {
  const byId = new Map((categories || []).map((c) => [c.id, c]))
  let cur = byId.get(categoryId)
  for (let i = 0; cur?.parentCategoryId && i < 32; i++) cur = byId.get(cur.parentCategoryId)
  return cur?.id
}

const labelOf = (o, isAr) => (isAr ? o.labelAr || o.labelEn : o.labelEn || o.labelAr)

/**
 * The filled spec values of a product as { key, label, value }, in template order, e.g. { label: 'Material', value: 'Cotton' }.
 * Select values show the option label. `max` limits the list (chips on a card).
 */
export function specRowsOf(product, templates, categories, isAr, max = Infinity) {
  const values = product?.specValues || product?.SpecValues
  if (!values || !Object.keys(values).length) return []
  const sectorId = sectorIdOfCategory(categories, product.categoryId)
  const tpl = (templates || []).find((x) => x.sectorId === sectorId)
  if (!tpl) return []
  const rows = []
  for (const f of tpl.fields || []) {
    const raw = values[f.key]
    if (raw === undefined || raw === null || String(raw).trim() === '') continue
    const option = (f.options || []).find((o) => o.value === raw)
    const value = option ? labelOf(option, isAr) : String(raw)
    rows.push({ key: f.key, label: labelOf(f, isAr), value })
    if (rows.length >= max) break
  }
  return rows
}

/**
 * A product name built from the filled template values, e.g. "Fabric Cotton 180": the sector's item noun first, then each value
 * in template order (select values as option labels). Returns '' when no value is filled, so nothing is suggested from the noun alone.
 */
export function suggestProductName(fields, values, isAr, itemNoun) {
  const parts = []
  for (const f of fields || []) {
    const raw = values?.[f.key]
    if (raw === undefined || raw === null || String(raw).trim() === '') continue
    if (f.type === 'unit') continue
    const option = (f.options || []).find((o) => o.value === raw)
    const text = option ? labelOf(option, isAr) : String(raw).trim()
    if (text) parts.push(text)
  }
  if (!parts.length) return ''
  return [itemNoun, ...parts].filter(Boolean).join(' ').trim()
}
