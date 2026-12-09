import { useTranslation } from '../../hooks/useTranslation'

/** Item 14: minimum order, whether the supplier issues invoices, and years active (from the profile API). */
export default function SupplierProfileFacts({ profile }) {
  const { t } = useTranslation()
  const p = profile || {}
  const invoices = p.issuesInvoices === true ? t('profile.facts.yes') : p.issuesInvoices === false ? t('profile.facts.no') : t('profile.facts.notStated')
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
