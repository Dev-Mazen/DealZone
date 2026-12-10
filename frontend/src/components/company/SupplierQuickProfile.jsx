import { useTranslation } from '../../hooks/useTranslation'
import { Chip, FieldShell, invalidClass } from '../rfq/wizard/WizardFields'
import { YEARS_CHOICES, yearsBucket } from '../../utils/supplierProfile'

const boxClass =
  'h-11 px-3 rounded-xl border border-[rgba(6,36,91,0.15)] text-base focus:outline-none focus:border-[#1266D6] focus:ring-2 focus:ring-[#1266D6]/15 text-[#1E293B] bg-white placeholder:text-[#94A3B8]'

/**
 * The short supplier-only questions at sign-up: minimum order, issues invoices, years active.
 * All optional; every chip also has a typed alternative. `values` / `onChange(patch)` are plain form values.
 */
export default function SupplierQuickProfile({ values, onChange, errors = {} }) {
  const { t } = useTranslation()
  const bucket = yearsBucket(values.yearsActive)
  return (
    <div className="space-y-5" data-testid="supplier-quick-profile">
      <FieldShell label={t('onboarding.supplier.minOrder')} required={false} hint={t('onboarding.supplier.minOrderHint')}>
        <div className="flex flex-wrap items-center gap-2">
          <Chip selected={values.minimumOrder === t('onboarding.supplier.minOrderNone')}
            onClick={() => onChange({ minimumOrder: t('onboarding.supplier.minOrderNone') })}>
            {t('onboarding.supplier.minOrderNone')}
          </Chip>
          <input id="supplier-min-order" type="text" maxLength={60} className={`${boxClass} w-56`}
            aria-label={t('onboarding.supplier.minOrder')} placeholder={t('onboarding.supplier.minOrderPlaceholder')}
            value={values.minimumOrder ?? ''} onChange={(e) => onChange({ minimumOrder: e.target.value })} />
        </div>
      </FieldShell>

      <FieldShell label={t('onboarding.supplier.invoices')} required={false}>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('onboarding.supplier.invoices')}>
          <Chip selected={values.issuesInvoices === 'yes'} onClick={() => onChange({ issuesInvoices: values.issuesInvoices === 'yes' ? '' : 'yes' })}>
            {t('profile.facts.yes')}
          </Chip>
          <Chip selected={values.issuesInvoices === 'no'} onClick={() => onChange({ issuesInvoices: values.issuesInvoices === 'no' ? '' : 'no' })}>
            {t('profile.facts.no')}
          </Chip>
        </div>
      </FieldShell>

      <FieldShell label={t('onboarding.supplier.years')} required={false} error={errors.yearsActive} errorId="supplier-years-error">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('onboarding.supplier.years')}>
          {YEARS_CHOICES.map((c) => (
            <Chip key={c.key} selected={bucket === c.key} onClick={() => onChange({ yearsActive: String(c.value) })}>
              {t(`onboarding.supplier.years.${c.key}`)}
            </Chip>
          ))}
          <span className="inline-flex items-center gap-2">
            <input id="supplier-years" type="number" inputMode="numeric" min="0" max="120" step="1" dir="ltr"
              className={`${boxClass} w-24 text-center ${invalidClass(errors.yearsActive)}`}
              aria-label={t('onboarding.supplier.years')} aria-invalid={errors.yearsActive ? true : undefined}
              value={values.yearsActive ?? ''} onChange={(e) => onChange({ yearsActive: e.target.value })} />
            <span className="text-sm text-[#64748B]">{t('onboarding.supplier.yearsUnit')}</span>
          </span>
        </div>
      </FieldShell>
    </div>
  )
}
