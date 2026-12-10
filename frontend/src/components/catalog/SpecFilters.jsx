import { useTranslation } from '../../hooks/useTranslation'

const boxClass =
  'h-10 w-24 px-2 rounded-xl border border-slate-200 text-sm text-center text-[#1E293B] focus:outline-none focus:border-[#1266D6] bg-white'

/** Query-string name of a spec filter: `spec.<key>` for an exact value, `spec.<key>.min` / `.max` for a number range. */
export const specParam = (key, part) => (part ? `spec.${key}.${part}` : `spec.${key}`)

/** Older links used these names; they map onto the generic ones so existing URLs keep working. */
export const LEGACY_SPEC_PARAMS = { material: 'spec.material', gsmMin: 'spec.gsm.min', gsmMax: 'spec.gsm.max' }

/** Moves the older link params (material, gsmMin, gsmMax) onto the generic spec.* ones. Returns the same object when nothing changes. */
export function migrateLegacySpecParams(params) {
  if (!Object.keys(LEGACY_SPEC_PARAMS).some((k) => params.get(k))) return null
  const next = new URLSearchParams(params)
  Object.entries(LEGACY_SPEC_PARAMS).forEach(([legacy, generic]) => {
    const v = next.get(legacy)
    next.delete(legacy)
    if (v && !next.get(generic)) next.set(generic, v)
  })
  return next
}

/** The `spec.*` values of a URLSearchParams as a flat { paramName: value } object. */
export function specValuesOf(params) {
  const out = {}
  params.forEach((v, k) => {
    if (k.startsWith('spec.') && v) out[k] = v
  })
  return out
}

/**
 * The template fields the marketplace can filter by: fields flagged `filterable` that are a select with options
 * (chips) or a number (min/max range). `sectorId` picks one sector's template; with no sector chosen the filters show
 * only when exactly one sector has a template (so keys of different sectors are never mixed).
 */
export function filterFieldsOf(templates, sectorId) {
  const list = Array.isArray(templates) ? templates : []
  const scoped = sectorId ? list.filter((tpl) => tpl.sectorId === sectorId) : list.length === 1 ? list : []
  return scoped
    .flatMap((tpl) => tpl.fields || [])
    .filter((f) => f.filterable && ((f.type === 'select' && f.options?.length) || f.type === 'number'))
}

/**
 * Marketplace filters built from the sector template: chips for select fields and a min/max range for number fields.
 * `value` is { [paramName]: string }; `onChange(patch)` updates one or more of them (null/'' clears one).
 */
export default function SpecFilters({ fields, value, onChange, FilterPill }) {
  const { t, language } = useTranslation()
  const isAr = language === 'ar'
  if (!fields?.length) return null
  return (
    <div className="flex items-center gap-2 flex-wrap" data-testid="spec-filters">
      {fields.map((f) => {
        const label = (isAr ? f.labelAr : f.labelEn) || f.labelEn || f.labelAr
        if (f.type === 'select') {
          const name = specParam(f.key)
          return (
            <span key={f.key} className="inline-flex items-center gap-2 flex-wrap" data-testid={`spec-filter-${f.key}`}>
              <span className="text-xs text-slate-400 font-bold">{label}</span>
              <FilterPill active={!value[name]} onClick={() => onChange({ [name]: null })} activeClass="bg-[#06245B] text-white">
                {t('common.all')}
              </FilterPill>
              {f.options.map((o) => (
                <FilterPill key={o.value} active={value[name] === o.value} onClick={() => onChange({ [name]: o.value })} activeClass="bg-[#1266D6] text-white">
                  {isAr ? o.labelAr || o.labelEn : o.labelEn || o.labelAr}
                </FilterPill>
              ))}
            </span>
          )
        }
        const min = specParam(f.key, 'min')
        const max = specParam(f.key, 'max')
        return (
          <span key={f.key} className="inline-flex items-center gap-1.5" data-testid={`spec-filter-${f.key}`}>
            <span className="text-xs text-slate-400 font-bold">{label}</span>
            <input type="number" inputMode="numeric" min="0" dir="ltr" className={boxClass} placeholder={t('marketplace.filterFrom')}
              aria-label={`${label} ${t('marketplace.filterFrom')}`} value={value[min] || ''} onChange={(e) => onChange({ [min]: e.target.value })} />
            <span className="text-slate-400">–</span>
            <input type="number" inputMode="numeric" min="0" dir="ltr" className={boxClass} placeholder={t('marketplace.filterTo')}
              aria-label={`${label} ${t('marketplace.filterTo')}`} value={value[max] || ''} onChange={(e) => onChange({ [max]: e.target.value })} />
          </span>
        )
      })}
    </div>
  )
}
