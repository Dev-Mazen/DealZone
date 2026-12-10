import { useTranslation } from '../../hooks/useTranslation'
import { Chip, FieldShell, invalidClass } from '../rfq/wizard/WizardFields'
import { daysKey } from '../rfq/wizard/rfqWizard'
import { MAX_QUOTE_DAYS } from '../../shared/validation/quoteSchema'

const boxClass =
  'h-11 px-3 rounded-xl border border-[rgba(6,36,91,0.15)] text-base focus:outline-none focus:border-[#1266D6] focus:ring-2 focus:ring-[#1266D6]/15 text-[#1E293B] bg-white placeholder:text-[#94A3B8]'

/**
 * A duration in days: quick chips plus a free number, always both (the chips only fill the number).
 * `value` is the typed text or a number; `hint` can show the resulting date.
 */
export default function DurationField({ id, label, choices, value, onChange, error, hint, required = true, labelledBy }) {
  const { t, language } = useTranslation()
  const isAr = language === 'ar'
  const days = value === '' || value == null ? null : Number(value)
  const errorId = error ? `${id}-error` : undefined
  return (
    <FieldShell label={label} required={required} error={error} errorId={errorId}>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-labelledby={labelledBy}>
        {choices.map((d) => (
          <Chip key={d} selected={days === d} onClick={() => onChange(d)}>{t(daysKey(d, isAr), { n: d })}</Chip>
        ))}
        <span className="inline-flex items-center gap-2">
          <input
            id={id}
            type="number"
            inputMode="numeric"
            min="1"
            max={MAX_QUOTE_DAYS}
            step="1"
            dir="ltr"
            className={`${boxClass} w-24 text-center ${invalidClass(error)}`}
            aria-label={label}
            aria-invalid={error ? true : undefined}
            aria-describedby={errorId}
            placeholder={t('wiz.daysPlaceholder')}
            value={value ?? ''}
            onChange={(e) => onChange(e.target.value)}
          />
          <span className="text-sm text-[#64748B]">{t('wiz.daysUnit')}</span>
        </span>
      </div>
      {hint && days != null && days > 0 && <p className="text-sm text-[#06245B] mt-2">{hint}</p>}
    </FieldShell>
  )
}
