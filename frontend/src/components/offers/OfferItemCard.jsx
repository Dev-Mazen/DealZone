import { useTranslation } from '../../hooks/useTranslation'
import { formatCurrency } from '../../utils/format'
import Input from '../ui/Input'
import { SpecValuesList } from '../rfq/SpecFields'
import { SpecField, FieldError } from '../rfq/wizard/WizardFields'
import { specFieldsOf } from '../rfq/wizard/rfqWizard'
import { rfqItemName } from '../../utils/rfqItem'

/**
 * One line of the quote form. Left to right: what the buyer asked for (name, spec values, notes), the supplier's
 * price, the quantity they can really supply (default all of it, partial is fine), and "I have an alternative":
 * the supplier changes spec values and the buyer sees a badge in the comparison.
 */
export default function OfferItemCard({ idx, rfqItem, unit, template, item, register, errors, onItem, disabled }) {
  const { t, language } = useTranslation()
  const isAr = language === 'ar'
  const unitText = unit?.symbol || rfqItem?.unitCode || ''
  const err = errors?.items?.[idx]
  const priceError = err?.unitPrice?.message
  const qtyError = err?.offeredQuantity?.message
  const altError = err?.altValues?.message
  const fields = specFieldsOf(template)
  const hasTemplate = fields.length > 0
  const altValues = item?.altValues || {}
  const altOther = item?.altOther || {}
  const offered = Number(item?.offeredQuantity)
  const requested = Number(rfqItem?.quantity)
  const partial = offered > 0 && offered < requested

  const setAlt = (patch) => onItem(idx, patch)
  const setValue = (key, value) => setAlt({ altValues: { ...altValues, [key]: value } })
  const setOther = (key, on) => setAlt({ altOther: { ...altOther, [key]: on } })

  return (
    <div className="p-4 bg-[#F4F7FB] rounded-xl space-y-4" data-testid="offer-item-card">
      <input type="hidden" {...register(`items.${idx}.rfqItemId`)} value={rfqItem?.id} />

      <div>
        <p className="text-sm font-semibold text-[#06245B]">
          {rfqItemName(rfqItem, isAr) || t('quote.items.itemN', { n: idx + 1 })}
          <span className="text-[#64748B] font-normal ms-2" dir="ltr">({rfqItem?.quantity} {unitText})</span>
        </p>
        <div className="mt-2 rounded-lg bg-white border border-[rgba(6,36,91,0.08)] p-3" data-testid="buyer-spec-card">
          <p className="text-xs font-semibold text-[#64748B]">{t('quote.spec.buyerAsked')}</p>
          <SpecValuesList display={rfqItem?.specDisplay} />
          {!rfqItem?.specDisplay?.length && rfqItem?.specifications && <p className="text-xs text-[#1E293B] mt-1" dir="auto">{rfqItem.specifications}</p>}
          {rfqItem?.notes && <p className="text-xs text-[#475569] mt-2" dir="auto">{rfqItem.notes}</p>}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Input
          {...register(`items.${idx}.unitPrice`)}
          type="number"
          inputMode="decimal"
          step="0.01"
          min="0.01"
          dir="ltr"
          label={t('quote.pricing.unitPrice', { unit: unitText || t('quote.pricing.unit') })}
          placeholder="0.00"
          error={priceError ? t(priceError) : undefined}
          disabled={disabled}
          required
        />
        <div>
          <Input
            {...register(`items.${idx}.offeredQuantity`)}
            type="number"
            inputMode="decimal"
            step="any"
            min="0"
            dir="ltr"
            label={t('quote.qty.label', { unit: unitText })}
            error={qtyError ? t(qtyError) : undefined}
            disabled={disabled}
            required
          />
          <p className="text-xs text-[#64748B] mt-1">
            {partial ? t('quote.qty.partial', { offered, requested, unit: unitText }) : t('quote.qty.help', { requested, unit: unitText })}
          </p>
        </div>
      </div>

      <Input
        {...register(`items.${idx}.notes`)}
        label={t('quote.pricing.itemNotes')}
        maxLength={300}
        error={err?.notes?.message ? t(err.notes.message) : undefined}
        disabled={disabled}
      />

      <div className="rounded-lg border border-[rgba(6,36,91,0.1)] bg-white p-3">
        <label className="flex items-start gap-2 text-sm font-medium text-[#06245B] cursor-pointer min-h-11">
          <input
            type="checkbox"
            className="mt-1 accent-[#06245B] w-4 h-4"
            checked={Boolean(item?.isAlternative)}
            onChange={(e) => setAlt({ isAlternative: e.target.checked })}
            disabled={disabled}
          />
          <span>
            {t('quote.alt.toggle')}
            <span className="block text-xs font-normal text-[#64748B]">{t('quote.alt.help')}</span>
          </span>
        </label>

        {item?.isAlternative && (
          <div className="mt-3 space-y-4" data-testid="alt-editor">
            {hasTemplate ? (
              fields.map((f) => (
                <SpecField
                  key={f.key}
                  field={{ ...f, required: false }}
                  item={{ values: altValues, otherOn: altOther }}
                  isAr={isAr}
                  allowUnsure={false}
                  onValue={(v) => setValue(f.key, v)}
                  onOther={(on) => setOther(f.key, on)}
                />
              ))
            ) : (
              <Input
                label={t('quote.alt.describe')}
                maxLength={100}
                value={altValues.other ?? ''}
                onChange={(e) => setValue('other', e.target.value)}
              />
            )}
            <FieldError id={`items-${idx}-alt-error`}>{altError ? t(altError) : ''}</FieldError>
          </div>
        )}
      </div>

      {Number(item?.unitPrice) > 0 && offered > 0 && (
        <p className="text-xs text-[#1266D6]">
          {t('quote.pricing.lineTotal')}: {formatCurrency(Number(item.unitPrice) * offered, language)}
        </p>
      )}
    </div>
  )
}
