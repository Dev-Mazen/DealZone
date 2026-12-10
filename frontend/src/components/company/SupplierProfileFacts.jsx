import { useTranslation } from '../../hooks/useTranslation'

/** "Yes (tax card)" / "No (field visit)"; the source is shown next to the value. Exported for the offer comparison. */
export function invoicesText(t, value, source) {
  if (value !== true && value !== false) return t('profile.facts.notStated')
  const v = value ? t('profile.facts.yes') : t('profile.facts.no')
  return source ? t('profile.facts.withSource', { value: v, source: t(`profile.facts.source.${source}`) }) : v
}

/** Item 14: minimum order, whether the supplier issues invoices, and years active (from the profile API). */
export default function SupplierProfileFacts({ profile }) {
  const { t } = useTranslation()
  const p = profile || {}
  const invoices = invoicesText(t, p.issuesInvoices, p.issuesInvoicesSource)
  const years = p.yearsActive != null ? t('profile.facts.years', { count: p.yearsActive }) : t('profile.facts.notStated')
  const rows = [
    ['moq', t('profile.facts.moq'), p.minimumOrder || t('profile.facts.notStated')],
    ['invoices', t('profile.facts.invoices'), invoices],
    ['years', t('profile.facts.yearsActive'), years],
  ]
  return (
    <div className="space-y-3 text-xs" data-testid="supplier-profile-facts">
      {rows.map(([key, label, value]) => (
        <div key={key} className="bg-slate-50 p-3 rounded-xl border border-slate-100 flex justify-between items-center gap-3">
          <span className="text-slate-500">{label}</span>
          <strong className="text-[#06245B] truncate max-w-[180px]">{value}</strong>
        </div>
      ))}
    </div>
  )
}
