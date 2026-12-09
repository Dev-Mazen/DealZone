import { useTranslation } from '../../hooks/useTranslation'

const inputClass =
  'w-full px-3 py-2.5 rounded-lg border border-[rgba(6,36,91,0.12)] text-sm focus:outline-none focus:border-[#1266D6] focus:ring-2 focus:ring-[#1266D6]/10 text-[#1E293B] bg-white'

const labelOf = (o, isAr) => (isAr ? o.labelAr || o.labelEn : o.labelEn || o.labelAr)

export function flattenCategories(tree) {
  const flat = []
  const walk = (cats) =>
    (cats || []).forEach((c) => {
      flat.push(c)
      walk(c.subCategories)
    })
  walk(tree)
  return flat
}

/** Template of the sector that owns a category (walks up to the root). Null when the sector has none (closed or no template). */
export function templateForCategory(templates, flatCategories, categoryId) {
  if (!categoryId || !templates?.length) return null
  const byId = new Map((flatCategories || []).map((c) => [c.id, c]))
  let cur = byId.get(categoryId)
  for (let depth = 0; cur?.parentCategoryId && depth < 32; depth += 1) cur = byId.get(cur.parentCategoryId)
  return templates.find((tpl) => tpl.sectorId === cur?.id) || null
}

/** The fields of a sector spec template, registered under items.<index>.specValues.<key>. */
export default function SpecFields({ fields, index, register }) {
  const { t, language } = useTranslation()
  const isAr = language === 'ar'
  if (!fields?.length) return null
  return (
    <div className="rounded-xl border border-[rgba(6,36,91,0.08)] bg-white p-4">
      <p className="text-sm font-semibold text-[#06245B] mb-3">{t('rfq.spec.title')}</p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {fields.map((f) => {
          const name = `items.${index}.specValues.${f.key}`
          const id = `spec-${index}-${f.key}`
          return (
            <div key={f.key}>
              <label htmlFor={id} className="block text-sm font-medium text-[#475569] mb-1">
                {labelOf(f, isAr)}
                {f.required ? ' *' : ''}
              </label>
              {f.type === 'select' || f.type === 'unit' ? (
                <select id={id} {...register(name)} required={f.required} className={inputClass}>
                  <option value="">{t('rfq.spec.choose')}</option>
                  {(f.options || []).map((o) => (
                    <option key={o.value} value={o.value}>
                      {labelOf(o, isAr)}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id={id}
                  {...register(name)}
                  required={f.required}
                  type={f.type === 'number' ? 'number' : 'text'}
                  inputMode={f.type === 'number' ? 'decimal' : undefined}
                  step={f.type === 'number' ? 'any' : undefined}
                  min={f.type === 'number' ? '0' : undefined}
                  className={inputClass}
                />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/**
 * Read-only list of an RFQ item's spec values. Labels come with the RFQ (resolved by the API in both languages,
 * whatever the sector's state); a field the template no longer has gets a generic label, never the raw key.
 */
export function SpecValuesList({ display }) {
  const { t, language } = useTranslation()
  const isAr = language === 'ar'
  if (!display?.length) return null
  return (
    <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs" data-testid="spec-values">
      {display.map((d) => {
        const label = (isAr ? d.labelAr : d.labelEn) || t('rfq.spec.generic')
        const value = (isAr ? d.valueAr : d.valueEn) || d.value
        return (
          <div key={d.key} className="flex gap-1">
            <dt className="text-[#64748B]">{label}:</dt>
            <dd className="text-[#1E293B] font-medium">{value}</dd>
          </div>
        )
      })}
    </dl>
  )
}
