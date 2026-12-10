import { useTranslation } from '../../hooks/useTranslation'

const boxClass =
  'h-10 w-24 px-2 rounded-xl border border-slate-200 text-sm text-center text-[#1E293B] focus:outline-none focus:border-[#1266D6] bg-white'

/** The template fields the marketplace can filter by: a select field named `material` and a number field named `gsm`. */
export function filterFieldsOf(templates) {
  const fields = (templates || []).flatMap((tpl) => tpl.fields || [])
  return {
    material: fields.find((f) => f.key === 'material' && f.type === 'select' && f.options?.length) || null,
    gsm: fields.find((f) => f.key === 'gsm' && f.type === 'number') || null,
  }
}

/**
 * Marketplace filters from the sector template: fabric material chips and a GSM range.
 * `value` is { material, gsmMin, gsmMax } (strings); `onChange(patch)` updates one or more of them.
 */
export default function SpecFilters({ fields, value, onChange, FilterPill }) {
  const { t, language } = useTranslation()
  const isAr = language === 'ar'
  if (!fields.material && !fields.gsm) return null
  return (
    <div className="flex items-center gap-2 flex-wrap" data-testid="spec-filters">
      {fields.material && (
        <>
          <span className="text-xs text-slate-400 font-bold">{isAr ? fields.material.labelAr : fields.material.labelEn}</span>
          <FilterPill active={!value.material} onClick={() => onChange({ material: null })} activeClass="bg-[#06245B] text-white">
            {t('common.all')}
          </FilterPill>
          {fields.material.options.map((o) => (
            <FilterPill key={o.value} active={value.material === o.value} onClick={() => onChange({ material: o.value })} activeClass="bg-[#1266D6] text-white">
              {isAr ? o.labelAr || o.labelEn : o.labelEn || o.labelAr}
            </FilterPill>
          ))}
        </>
      )}
      {fields.gsm && (
        <span className="inline-flex items-center gap-1.5">
          <span className="text-xs text-slate-400 font-bold">{isAr ? fields.gsm.labelAr : fields.gsm.labelEn}</span>
          <input type="number" inputMode="numeric" min="0" dir="ltr" className={boxClass} placeholder={t('marketplace.gsmMin')}
            aria-label={t('marketplace.gsmMin')} value={value.gsmMin || ''} onChange={(e) => onChange({ gsmMin: e.target.value })} />
          <span className="text-slate-400">–</span>
          <input type="number" inputMode="numeric" min="0" dir="ltr" className={boxClass} placeholder={t('marketplace.gsmMax')}
            aria-label={t('marketplace.gsmMax')} value={value.gsmMax || ''} onChange={(e) => onChange({ gsmMax: e.target.value })} />
        </span>
      )}
    </div>
  )
}
