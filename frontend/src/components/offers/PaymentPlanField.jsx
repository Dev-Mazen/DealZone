import { useWatch } from 'react-hook-form'
import { useTranslation } from '../../hooks/useTranslation'
import { Chip, FieldError, invalidClass } from '../rfq/wizard/WizardFields'
import { PAYMENT_PRESETS, MAX_BALANCE_DAYS, paymentPlanText } from '../../utils/paymentPlan'

const boxClass =
  'h-11 px-3 rounded-xl border border-[rgba(6,36,91,0.15)] text-base focus:outline-none focus:border-[#1266D6] focus:ring-2 focus:ring-[#1266D6]/15 text-[#1E293B] bg-white placeholder:text-[#94A3B8]'

/**
 * The structured payment plan of a quote: ready presets or a custom split (deposit % and when the rest is due).
 * Stored as `depositPercent` + `balanceDueDays`; `paymentPreset` only remembers which button is selected.
 * The free-text payment terms are an optional note below.
 */
export default function PaymentPlanField({ register, control, setValue, errors }) {
  const { t, language } = useTranslation()
  const preset = useWatch({ control, name: 'paymentPreset' })
  const deposit = useWatch({ control, name: 'depositPercent' })
  const days = useWatch({ control, name: 'balanceDueDays' })
  const custom = preset === 'custom'
  const depositNum = deposit === '' || deposit == null ? null : Number(deposit)
  const hasBalance = depositNum == null || depositNum < 100
  const onDelivery = days === '' || days == null || Number(days) === 0
  const err = (e) => (e?.message ? t(e.message) : undefined)
  const depositError = err(errors.depositPercent)
  const daysError = err(errors.balanceDueDays)
  const set = (name, value) => setValue(name, value, { shouldDirty: true, shouldValidate: true })

  const choose = (p) => {
    set('paymentPreset', p.id)
    set('depositPercent', p.deposit)
    set('balanceDueDays', p.balanceDays ?? '')
  }
  const summary = paymentPlanText({ depositPercent: deposit, balanceDueDays: days }, t, language)

  return (
    <div className="space-y-4" data-testid="payment-plan">
      <fieldset>
        <legend className="block text-sm font-semibold text-[#06245B] mb-1">{t('payPlan.title')} *</legend>
        <p className="text-xs text-[#64748B] mb-2">{t('payPlan.hint')}</p>
        <div className="flex flex-wrap gap-2">
          {PAYMENT_PRESETS.map((p) => (
            <Chip key={p.id} selected={preset === p.id} onClick={() => choose(p)}>{t(`payPlan.preset.${p.id}`)}</Chip>
          ))}
          <Chip selected={custom} onClick={() => set('paymentPreset', 'custom')}>{t('payPlan.preset.custom')}</Chip>
        </div>
        {summary && !custom && <p className="text-sm text-[#06245B] mt-2" data-testid="plan-summary">{summary}</p>}
      </fieldset>

      {custom && (
        <div className="rounded-xl border border-[rgba(6,36,91,0.1)] bg-white p-3 space-y-4" data-testid="plan-custom">
          <div>
            <label htmlFor="quote-deposit" className="block text-sm font-medium text-[#1E293B] mb-1">{t('payPlan.deposit.label')}</label>
            <input
              id="quote-deposit"
              {...register('depositPercent')}
              type="number"
              inputMode="decimal"
              min="0"
              max="100"
              step="0.01"
              dir="ltr"
              className={`${boxClass} w-32 ${invalidClass(depositError)}`}
              aria-invalid={depositError ? true : undefined}
              aria-describedby={depositError ? 'quote-deposit-error' : undefined}
            />
            <p className="text-xs text-[#64748B] mt-1">{t('payPlan.deposit.help')}</p>
            <FieldError id="quote-deposit-error">{depositError}</FieldError>
          </div>

          {hasBalance && (
            <div>
              <p className="block text-sm font-medium text-[#1E293B] mb-2">{t('payPlan.balance.label')}</p>
              <div className="flex flex-wrap items-center gap-2">
                <Chip selected={onDelivery} onClick={() => set('balanceDueDays', 0)}>{t('payPlan.balance.onDelivery')}</Chip>
                <span className="inline-flex items-center gap-2">
                  <input
                    id="quote-balance-days"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    max={MAX_BALANCE_DAYS}
                    step="1"
                    dir="ltr"
                    className={`${boxClass} w-24 text-center ${invalidClass(daysError)}`}
                    aria-label={t('payPlan.balance.afterDays')}
                    aria-invalid={daysError ? true : undefined}
                    aria-describedby={daysError ? 'quote-balance-error' : undefined}
                    placeholder={t('wiz.daysPlaceholder')}
                    value={onDelivery ? '' : days}
                    onChange={(e) => set('balanceDueDays', e.target.value)}
                  />
                  <span className="text-sm text-[#64748B]">{t('payPlan.balance.daysUnit')}</span>
                </span>
              </div>
              <FieldError id="quote-balance-error">{daysError}</FieldError>
            </div>
          )}
          {summary && <p className="text-sm text-[#06245B]" data-testid="plan-summary">{summary}</p>}
        </div>
      )}

      {depositNum === 0 && <p className="text-xs text-[#64748B]">{t('payPlan.noDepositNote')}</p>}

      <div>
        <label htmlFor="quote-payment-note" className="block text-sm font-medium text-[#1E293B] mb-1">{t('quote.paymentNote.label')}</label>
        <input
          id="quote-payment-note"
          {...register('paymentTerms')}
          maxLength={250}
          placeholder={t('quote.paymentNote.placeholder')}
          className={`${boxClass} w-full`}
        />
        <FieldError id="quote-payment-note-error">{err(errors.paymentTerms)}</FieldError>
      </div>
    </div>
  )
}
