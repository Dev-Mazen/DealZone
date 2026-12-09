import { useWatch } from 'react-hook-form'
import { useTranslation } from '../../hooks/useTranslation'
import { useGovernorates } from '../../hooks/useGovernorates'
import { DELIVERY_SCOPES } from '../../shared/validation/quoteSchema'
import { NEGOTIATION_NOTE_MAX } from '../../shared/validation/negotiationNote'

/** Item 13 quote terms: deposit %, delivery scope, governorates (from the API), delivery cost. */
export default function QuoteTermsFields({ register, control, setValue, errors }) {
  const { t, language } = useTranslation()
  const isAr = language === 'ar'
  const { options } = useGovernorates(isAr)
  const scope = useWatch({ control, name: 'deliveryScope' })
  const selected = useWatch({ control, name: 'deliveryGovernorateCodes' }) || []
  const err = (e) => (e?.message ? <p className="text-xs text-[#EF4444] mt-1">{t(e.message)}</p> : null)
  const input = 'w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white'

  const toggle = (code) =>
    setValue('deliveryGovernorateCodes', selected.includes(code) ? selected.filter((c) => c !== code) : [...selected, code], { shouldValidate: true })

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="quote-deposit" className="block text-sm font-medium text-[#1E293B] mb-1">{t('quote.deposit.label')}</label>
        <input id="quote-deposit" {...register('depositPercent')} type="number" inputMode="decimal" min="1" max="100" step="0.01" dir="ltr" className={input} />
        <p className="text-xs text-[#64748B] mt-1">{t('quote.deposit.help')}</p>
        {err(errors.depositPercent)}
      </div>

      <fieldset>
        <legend className="block text-sm font-medium text-[#1E293B] mb-2">{t('quote.deliveryScope.label')} *</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {DELIVERY_SCOPES.map((s) => (
            <label key={s} className={`flex items-center gap-2 p-2.5 rounded-lg border text-sm cursor-pointer ${scope === s ? 'border-[#1266D6] bg-[#EAF4FF]' : 'border-slate-200'}`}>
              <input type="radio" value={s} {...register('deliveryScope')} className="accent-[#06245B]" />
              {t(`quote.deliveryScope.${s}`)}
            </label>
          ))}
        </div>
        {err(errors.deliveryScope)}
      </fieldset>

      {scope === 'SelectedGovernorates' && (
        <fieldset>
          <legend className="block text-sm font-medium text-[#1E293B] mb-2">{t('quote.deliveryGovernorates.label')} *</legend>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-56 overflow-y-auto p-2 rounded-lg border border-slate-200 bg-white">
            {options.map((g) => (
              <label key={g.code} className="flex items-center gap-2 text-sm py-1">
                <input type="checkbox" checked={selected.includes(g.code)} onChange={() => toggle(g.code)} className="accent-[#06245B]" />
                {g.label}
              </label>
            ))}
          </div>
          {err(errors.deliveryGovernorateCodes)}
        </fieldset>
      )}

      {scope && scope !== 'WarehousePickup' && (
        <div>
          <label htmlFor="quote-delivery-cost" className="block text-sm font-medium text-[#1E293B] mb-1">{t('quote.deliveryCost.label')} *</label>
          <input id="quote-delivery-cost" {...register('deliveryCost')} type="number" inputMode="decimal" min="0" step="0.01" dir="ltr" className={input} />
          <p className="text-xs text-[#64748B] mt-1">{t('quote.deliveryCost.help')}</p>
          {err(errors.deliveryCost)}
        </div>
      )}
      {scope === 'WarehousePickup' && <p className="text-xs text-[#64748B]">{t('quote.deliveryScope.pickupHelp')}</p>}

      <div>
        <label htmlFor="quote-notes" className="block text-sm font-medium text-[#1E293B] mb-1">{t('quote.notes.label')}</label>
        <textarea id="quote-notes" {...register('notes')} rows={3} maxLength={NEGOTIATION_NOTE_MAX} className="w-full p-2.5 rounded-lg border border-slate-300 text-sm" />
        <p className="text-xs text-[#64748B] mt-1">{t('quote.notes.help')}</p>
        {err(errors.notes)}
      </div>
    </div>
  )
}
