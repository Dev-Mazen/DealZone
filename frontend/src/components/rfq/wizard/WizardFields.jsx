import { Check, Grid3x3, Layers, Package, Shirt, Scissors } from 'lucide-react'
import { useTranslation } from '../../../hooks/useTranslation'
import {
  COLOUR_SWATCHES, NUMBER_PRESETS, OTHER, UNSURE, isOtherChosen, unitFieldOf, FALLBACK_UNITS,
  CLOSING_DAY_CHOICES, NEEDED_BY_CHOICES, MIN_CLOSING_DAYS, MAX_CLOSING_DAYS, closingDaysOf, daysKey, addDays, toDateInput,
} from './rfqWizard'

const inputClass =
  'w-full h-11 px-3 rounded-xl border border-[rgba(6,36,91,0.15)] text-base focus:outline-none focus:border-[#1266D6] focus:ring-2 focus:ring-[#1266D6]/15 text-[#1E293B] bg-white placeholder:text-[#94A3B8]'

/** Same box with a red border when it has an error (the message itself sits right under it). */
export const invalidClass = (error) => (error ? 'border-[#DC2626]! focus:border-[#DC2626]!' : '')
const aria = (error, errorId) => ({ 'aria-invalid': error ? true : undefined, 'aria-describedby': error && errorId ? errorId : undefined })

const labelOf = (o, isAr) => (isAr ? o.labelAr || o.labelEn : o.labelEn || o.labelAr)

/* ------------------------------ small pieces ------------------------------ */

export function ProgressBar({ step, names, helper }) {
  const { t } = useTranslation()
  const total = names.length
  return (
    <div className="space-y-2" role="group" aria-label={t('wiz.progress')}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-bold text-[#06245B]">{names[step]}</h2>
        <span className="text-sm text-[#64748B] shrink-0" data-testid="wizard-step-label">{t('wiz.step', { current: step + 1, total })}</span>
      </div>
      <div className="flex gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={step + 1}>
        {names.map((n, i) => (
          <div key={n} className={`h-2 flex-1 rounded-full transition-colors ${i <= step ? 'bg-[#1266D6]' : 'bg-[#E2E8F0]'}`} />
        ))}
      </div>
      {helper && <p className="text-sm text-[#64748B] pt-1">{helper}</p>}
    </div>
  )
}

export function Chip({ selected, onClick, children, className = '', disabled }) {
  return (
    <button
      type="button"
      aria-pressed={Boolean(selected)}
      disabled={disabled}
      onClick={onClick}
      className={`min-h-11 px-4 rounded-full border text-sm font-medium transition-colors inline-flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed ${
        selected
          ? 'bg-[#1266D6] border-[#1266D6] text-white'
          : 'bg-white border-[rgba(6,36,91,0.18)] text-[#06245B] hover:bg-[#EAF4FF]'
      } ${className}`}
    >
      {selected && <Check size={14} aria-hidden="true" />}
      {children}
    </button>
  )
}

export function FieldError({ id, children }) {
  if (!children) return null
  return <p id={id} role="alert" data-field-error className="text-sm text-[#DC2626] mt-1.5">{children}</p>
}

export function FieldShell({ label, required, hint, error, errorId, children }) {
  const { t } = useTranslation()
  return (
    <div>
      <p className="text-sm font-semibold text-[#06245B] mb-2">
        {label}{' '}
        <span className="font-normal text-[#64748B]">{required ? '*' : `(${t('wiz.optional')})`}</span>
      </p>
      {hint && <p className="text-xs text-[#64748B] mb-2">{hint}</p>}
      {children}
      <FieldError id={errorId}>{error}</FieldError>
    </div>
  )
}

/* ------------------------------ sector cards ------------------------------ */

const SECTOR_ICONS = { TEXTILES: Shirt, METALS: Layers }

export function SectorCards({ sectors, value, onChange }) {
  const { t } = useTranslation()
  return (
    <div className="grid grid-cols-3 gap-2 sm:gap-3" role="radiogroup" aria-label={t('wiz.step1.sector')}>
      {sectors.map((s) => {
        const Icon = SECTOR_ICONS[s.code] || Package
        const selected = value === s.id
        return (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(s.id)}
            className={`text-center rounded-2xl border p-3 min-h-[104px] transition-colors flex flex-col items-center justify-center gap-2 ${
              selected ? 'border-[#1266D6] bg-[#EAF4FF] ring-2 ring-[#1266D6]/20' : 'border-[rgba(6,36,91,0.15)] bg-white hover:bg-[#F4F7FB]'
            }`}
          >
            <span className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${s.isOpen ? 'bg-[#1266D6] text-white' : 'bg-[#E2E8F0] text-[#64748B]'}`}>
              <Icon size={22} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block font-bold text-[#06245B] text-sm sm:text-base">{s.name}</span>
              {!s.isOpen && (
                <span className="inline-block mt-1 text-[11px] font-semibold text-[#1266D6] bg-white border border-[#1266D6]/30 rounded-full px-2 py-0.5">
                  {t('sector.comingSoon')}
                </span>
              )}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/* ------------------------------ spec fields ------------------------------- */

const FABRIC_ICONS = { woven: Grid3x3, knitted: Layers, nonwoven: Scissors }

/**
 * One template field. Choices only speed things up: every list has "Other" (free text), optional fields have
 * "Not sure", and number/colour shortcuts only fill the box, which stays editable.
 */
export function SpecField({ field, item, isAr, onValue, onOther, error, errorId, allowUnsure = true }) {
  const { t } = useTranslation()
  const raw = (item.values?.[field.key] ?? '').toString()
  const unsure = raw === UNSURE
  const otherOn = isOtherChosen(item, field.key)
  const label = labelOf(field, isAr)
  const notSureChip = allowUnsure && !field.required && (
    <Chip selected={unsure} onClick={() => { onOther(false); onValue(UNSURE) }}>{t('wiz.notSure')}</Chip>
  )
  const unsureHint = unsure && <p className="text-xs text-[#64748B] mt-2">{t('wiz.notSureHint')}</p>

  if (field.type === 'select') {
    const options = (field.options || []).filter((o) => o.value !== OTHER)
    const cards = field.key === 'fabricType'
    return (
      <FieldShell label={label} required={field.required} error={error} errorId={errorId}>
        <div className={cards ? 'grid grid-cols-2 sm:grid-cols-4 gap-2' : 'flex flex-wrap gap-2'}>
          {options.map((o) => {
            const selected = raw === o.value && !otherOn
            if (cards) {
              const Icon = FABRIC_ICONS[o.value] || Package
              return (
                <button
                  key={o.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => { onOther(false); onValue(o.value) }}
                  className={`rounded-xl border min-h-[76px] p-3 flex flex-col items-center justify-center gap-1.5 text-sm font-medium transition-colors ${
                    selected ? 'border-[#1266D6] bg-[#EAF4FF] text-[#06245B] ring-2 ring-[#1266D6]/20' : 'border-[rgba(6,36,91,0.15)] bg-white text-[#06245B] hover:bg-[#F4F7FB]'
                  }`}
                >
                  <Icon size={22} className={selected ? 'text-[#1266D6]' : 'text-[#64748B]'} aria-hidden="true" />
                  {labelOf(o, isAr)}
                </button>
              )
            }
            return (
              <Chip key={o.value} selected={selected} onClick={() => { onOther(false); onValue(o.value) }}>
                {labelOf(o, isAr)}
              </Chip>
            )
          })}
          <Chip selected={otherOn} className={cards ? 'rounded-xl min-h-[76px] justify-center' : ''} onClick={() => { if (!otherOn) { onOther(true); onValue('') } }}>{t('wiz.other')}</Chip>
          {notSureChip}
        </div>
        {otherOn && (
          <input
            autoFocus
            className={`${inputClass} mt-3`}
            aria-label={`${label} — ${t('wiz.other')}`}
            placeholder={t('wiz.otherPlaceholder')}
            maxLength={200}
            value={raw}
            onChange={(e) => onValue(e.target.value)}
          />
        )}
        {unsureHint}
      </FieldShell>
    )
  }

  if (field.type === 'number') {
    const presets = NUMBER_PRESETS[field.key] || []
    return (
      <FieldShell label={label} required={field.required} error={error} errorId={errorId}>
        <div className="flex flex-wrap gap-2 mb-3">
          {presets.map((p) => (
            <Chip key={p.id} selected={raw === String(p.value)} onClick={() => onValue(String(p.value))}>
              {p.labelKey ? `${t(p.labelKey)} · ${p.value}` : p.value}
            </Chip>
          ))}
          {notSureChip}
        </div>
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          className={inputClass}
          aria-label={label}
          placeholder={t('wiz.valuePlaceholder')}
          disabled={unsure}
          value={unsure ? '' : raw}
          onChange={(e) => onValue(e.target.value)}
        />
        {unsureHint}
      </FieldShell>
    )
  }

  // text (colour gets swatches)
  const swatches = field.key === 'colour' ? COLOUR_SWATCHES : []
  return (
    <FieldShell label={label} required={field.required} error={error} errorId={errorId}>
      {swatches.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-3">
          {swatches.map((s) => {
            const name = t(`wiz.colour.${s.id}`)
            const selected = raw === name
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={selected}
                aria-label={name}
                title={name}
                onClick={() => onValue(name)}
                className={`w-11 h-11 rounded-full border-2 flex items-center justify-center transition-shadow ${selected ? 'border-[#1266D6] ring-2 ring-[#1266D6]/30' : 'border-[rgba(6,36,91,0.2)]'}`}
                style={{ backgroundColor: s.hex }}
              >
                {selected && <Check size={16} className={s.id === 'white' || s.id === 'yellow' || s.id === 'beige' ? 'text-[#06245B]' : 'text-white'} aria-hidden="true" />}
              </button>
            )
          })}
          {notSureChip}
        </div>
      )}
      {swatches.length === 0 && <div className="flex flex-wrap gap-2 mb-3">{notSureChip}</div>}
      <input
        className={inputClass}
        aria-label={label}
        placeholder={t('wiz.otherPlaceholder')}
        maxLength={200}
        disabled={unsure}
        value={unsure ? '' : raw}
        onChange={(e) => onValue(e.target.value)}
      />
      {unsureHint}
    </FieldShell>
  )
}

/* --------------------------- quantity + unit control ----------------------- */

export function QuantityControl({ item, template, isAr, onQuantity, onUnit, error, errorId, label }) {
  const { t } = useTranslation()
  const unitField = unitFieldOf(template)
  const units = unitField?.options?.length
    ? unitField.options.map((o) => ({ value: o.value, label: labelOf(o, isAr) }))
    : FALLBACK_UNITS.map((v) => ({ value: v, label: t(`wiz.unit.${v}`) }))
  const unit = item.values?.quantityUnit || units[0].value
  return (
    <FieldShell label={label} required error={error} errorId={errorId}>
      <div className="flex gap-2 items-stretch">
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          className={`${inputClass} flex-1 min-w-0 ${invalidClass(error)}`}
          aria-label={label}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          value={item.quantity}
          onChange={(e) => onQuantity(e.target.value)}
        />
        <div className="flex rounded-xl border border-[rgba(6,36,91,0.15)] overflow-hidden shrink-0" role="group" aria-label={t('wiz.unit')}>
          {units.map((u) => (
            <button
              key={u.value}
              type="button"
              aria-pressed={unit === u.value}
              onClick={() => onUnit(u.value)}
              className={`px-4 min-h-11 text-sm font-semibold transition-colors ${unit === u.value ? 'bg-[#1266D6] text-white' : 'bg-white text-[#06245B] hover:bg-[#EAF4FF]'}`}
            >
              {u.label}
            </button>
          ))}
        </div>
      </div>
    </FieldShell>
  )
}

/* ------------------------------ durations -------------------------------- */

const boxClass =
  'h-11 px-3 rounded-xl border border-[rgba(6,36,91,0.15)] text-base focus:outline-none focus:border-[#1266D6] focus:ring-2 focus:ring-[#1266D6]/15 text-[#1E293B] bg-white placeholder:text-[#94A3B8]'

/** Quotes deadline: quick day chips plus any number of days. `value` is the typed text or a number. */
export function ClosingDaysField({ value, onChange, dateText, error, errorId, isAr }) {
  const { t } = useTranslation()
  const days = closingDaysOf(value)
  return (
    <FieldShell label={t('wiz.deadline')} required hint={t('wiz.deadlineHint')} error={error} errorId={errorId}>
      <div className="flex flex-wrap items-center gap-2">
        {CLOSING_DAY_CHOICES.map((d) => (
          <Chip key={d} selected={days === d} onClick={() => onChange(d)}>{t(daysKey(d, isAr), { n: d })}</Chip>
        ))}
        <span className="inline-flex items-center gap-2">
          <input
            type="number"
            inputMode="numeric"
            min={MIN_CLOSING_DAYS}
            max={MAX_CLOSING_DAYS}
            step="1"
            className={`${boxClass} w-24 text-center ${invalidClass(error)}`}
            aria-label={t('wiz.daysInput')}
            placeholder={t('wiz.daysPlaceholder')}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            {...aria(error, errorId)}
          />
          <span className="text-sm text-[#64748B]">{t('wiz.daysUnit')}</span>
        </span>
      </div>
      {dateText && days != null && <p className="text-sm text-[#06245B] mt-2" data-testid="deadline-date">{dateText}</p>}
    </FieldShell>
  )
}

/** Needed-by: "not fixed" / in 2 weeks / 1 month / 2 months chips plus a free date. */
export function NeededByField({ value, onChange, minDate, closingDays, error, errorId, isAr }) {
  const { t } = useTranslation()
  const choices = NEEDED_BY_CHOICES.map((n) => ({ n, date: toDateInput(addDays(n)) }))
  return (
    <FieldShell label={t('wiz.neededBy')} hint={t('wiz.neededByHint')} error={error} errorId={errorId}>
      <div className="flex flex-wrap gap-2 mb-3">
        <Chip selected={!value} onClick={() => onChange('')}>{t('wiz.neededByNone')}</Chip>
        {choices.map(({ n, date }) => (
          <Chip key={n} selected={value === date} disabled={closingDays != null && n < closingDays} onClick={() => onChange(date)}>
            {t(`wiz.neededBy.in${n}`)}
          </Chip>
        ))}
      </div>
      <input
        type="date"
        dir="ltr"
        className={`${inputClass} ${isAr ? 'text-end' : ''} ${invalidClass(error)}`}
        aria-label={t('wiz.neededBy')}
        min={minDate}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        {...aria(error, errorId)}
      />
    </FieldShell>
  )
}

export { inputClass }
