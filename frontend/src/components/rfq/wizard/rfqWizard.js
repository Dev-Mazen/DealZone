/**
 * Pure logic of the 3-step RFQ wizard (no React): state shape, template-driven rules, validation, title,
 * payload and the local draft. The field list always comes from the sector template (data); the presets
 * below are only shortcuts that fill a value, never a limit (every field also takes any typed value).
 */

export const DRAFT_KEY = 'dz.rfqDraft.v1'
const DRAFT_MAX_AGE_MS = 14 * 24 * 3600 * 1000

export const UNSURE = 'unsure'
export const OTHER = 'other'
export const CLOSING_DAY_CHOICES = [3, 7, 14]
export const DEFAULT_CLOSING_DAYS = 7
/** Sanity bounds for the typed number of days (a typo guard, not a business rule). */
export const MIN_CLOSING_DAYS = 1
export const MAX_CLOSING_DAYS = 365
/** "Needed by" shortcuts: days from today. They only fill the date, which stays editable. */
export const NEEDED_BY_CHOICES = [14, 30, 60]

/** The typed number of days as a whole number, or null when it is empty / not a valid whole number in range. */
export const closingDaysOf = (value) => {
  const n = Number(value)
  return value !== '' && value != null && Number.isInteger(n) && n >= MIN_CLOSING_DAYS && n <= MAX_CLOSING_DAYS ? n : null
}

/** i18n key for "N days" in the right plural form (Arabic: يوم / يومين / أيام / يوم). */
export function daysKey(n, isAr) {
  if (n === 1) return 'wiz.days.one'
  if (!isAr) return 'wiz.days'
  if (n === 2) return 'wiz.days.two'
  const last = n % 100
  return last >= 3 && last <= 10 ? 'wiz.days.few' : 'wiz.days'
}

/** Shortcuts per template field key; unknown keys simply get a plain input. */
export const NUMBER_PRESETS = {
  gsm: [
    { id: 'light', value: 120, labelKey: 'wiz.gsm.light' },
    { id: 'medium', value: 180, labelKey: 'wiz.gsm.medium' },
    { id: 'heavy', value: 260, labelKey: 'wiz.gsm.heavy' },
  ],
  width: [150, 160, 180].map((v) => ({ id: String(v), value: v })),
}

export const COLOUR_SWATCHES = [
  { id: 'white', hex: '#FFFFFF' }, { id: 'black', hex: '#111827' }, { id: 'navy', hex: '#06245B' },
  { id: 'grey', hex: '#9CA3AF' }, { id: 'red', hex: '#DC2626' }, { id: 'blue', hex: '#1266D6' },
  { id: 'green', hex: '#16A34A' }, { id: 'yellow', hex: '#FACC15' }, { id: 'beige', hex: '#D9C8A9' },
  { id: 'brown', hex: '#7C4A21' },
]

/** Units offered when the sector has no template (closed sector); values match the template unit values. */
export const FALLBACK_UNITS = ['meter', 'kg', 'ton']

let counter = 0
export const newItem = () => ({ id: `it${Date.now().toString(36)}${counter++}`, values: {}, otherOn: {}, quantity: '', productName: '', materialId: '', categoryId: '' })

export const toDateInput = (d) => {
  const x = new Date(d)
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}
export const addDays = (n, from = new Date()) => {
  const d = new Date(from)
  d.setDate(d.getDate() + n)
  return d
}

export const initialState = () => ({
  step: 0,
  sectorId: '',
  items: [newItem()],
  description: '', // closed sector only: free text instead of a template
  notes: '',
  governorate: '',
  city: '',
  closingDays: DEFAULT_CLOSING_DAYS,
  neededBy: '',
  title: '',
  titleEdited: false,
  targetSupplierId: '',
  targetSupplierName: '',
})

const labelOf = (o, isAr) => (isAr ? o.labelAr || o.labelEn : o.labelEn || o.labelAr)

/** Template fields the buyer fills in step 1 (the unit is part of the quantity control in step 2). */
export const specFieldsOf = (template) => (template?.fields || []).filter((f) => f.type !== 'unit')
export const unitFieldOf = (template) => (template?.fields || []).find((f) => f.type === 'unit')

/** Select options plus the one "Other" entry (the template's own `other` option, or an added one). */
export const hasOwnOther = (field) => (field.options || []).some((o) => o.value === OTHER)

export const effectiveValue = (item, field) => {
  const raw = (item.values?.[field.key] ?? '').toString().trim()
  return raw
}
export const isOtherChosen = (item, key) => Boolean(item.otherOn?.[key])
export const isUnsure = (item, key) => item.values?.[key] === UNSURE

/** Human text of a value in the page language (option label, "Not sure" or the typed text). */
export function displayValue(field, item, isAr, t) {
  const v = effectiveValue(item, field)
  if (!v) return ''
  if (v === UNSURE) return t('wiz.notSure')
  const opt = (field.options || []).find((o) => o.value === v)
  if (opt && !isOtherChosen(item, field.key)) return labelOf(opt, isAr)
  return v
}

export const unitValueOf = (item, template) => {
  const f = unitFieldOf(template)
  const v = item.values?.quantityUnit || f?.options?.[0]?.value || FALLBACK_UNITS[0]
  return v
}

export function unitLabel(item, template, isAr, t) {
  const f = unitFieldOf(template)
  const v = unitValueOf(item, template)
  const opt = f?.options?.find((o) => o.value === v)
  return opt ? labelOf(opt, isAr) : t(`wiz.unit.${v}`)
}

/* ------------------------------ validation ------------------------------ */

/** Errors per step: [{ step, id, key, params }] — `key` is an i18n key, shown inline next to the field. */
export function validate(state, template, closed) {
  const errors = []
  const add = (step, id, key, params) => errors.push({ step, id, key, params })

  if (!state.sectorId) add(0, 'sector', 'wiz.err.sector')

  if (state.sectorId && closed) {
    if (state.description.trim().length < 3) add(0, 'description', 'wiz.err.describe')
  } else if (state.sectorId) {
    state.items.forEach((item, i) => {
      specFieldsOf(template).forEach((f) => {
        if (f.required && !effectiveValue(item, f)) add(0, `item${i}.${f.key}`, 'wiz.err.field', { index: i })
      })
    })
  }

  state.items.forEach((item, i) => {
    if (closed && i > 0) return
    const q = Number(item.quantity)
    if (!(q > 0)) add(1, `item${i}.quantity`, 'wiz.err.qty', { index: i })
  })
  if (!state.governorate) add(1, 'governorate', 'wiz.err.gov')
  const days = closingDaysOf(state.closingDays)
  if (days == null) add(1, 'closingDays', 'wiz.err.days', { min: MIN_CLOSING_DAYS, max: MAX_CLOSING_DAYS })
  if (state.neededBy && days != null) {
    const closing = toDateInput(addDays(days))
    if (state.neededBy < closing) add(1, 'neededBy', 'wiz.err.neededBy')
  }

  if (state.title.trim().length < 5) add(2, 'title', 'wiz.err.title')
  return errors
}

/* -------------------------------- title --------------------------------- */

export function materialNameOf(item, template, isAr, t, fallback = '') {
  const parts = []
  // The item name is built from the first two descriptive fields (choice or text) of the sector template.
  specFieldsOf(template).filter((f) => f.type === 'select' || f.type === 'text').slice(0, 2).forEach((f) => {
    const v = effectiveValue(item, f)
    if (v && v !== UNSURE) parts.push(displayValue(f, item, isAr, t))
  })
  return (item.productName || parts.join(' ') || fallback).slice(0, 200)
}

export function autoTitle(state, template, closed, isAr, t, fmtNumber = (n) => String(n)) {
  if (closed) return state.description.trim().replace(/\s+/g, ' ').slice(0, 80)
  const item = state.items[0]
  if (!item) return ''
  const gsmField = (template?.fields || []).find((f) => f.key === 'gsm')
  const name = materialNameOf(item, template, isAr, t)
  const gsm = gsmField && item.values?.gsm && item.values.gsm !== UNSURE ? `${item.values.gsm} ${t('wiz.gsmShort')}` : ''
  const q = Number(item.quantity) > 0 ? `${fmtNumber(Number(item.quantity))} ${unitLabel(item, template, isAr, t)}` : ''
  const more = state.items.length > 1 ? ` (+${state.items.length - 1})` : ''
  return [[name, gsm].filter(Boolean).join(' '), q].filter(Boolean).join(' — ') + more
}

/* -------------------------------- payload ------------------------------- */

const cleanValues = (item, template) => {
  const out = {}
  ;(template?.fields || []).forEach((f) => {
    if (f.type === 'unit') return
    const v = effectiveValue(item, f)
    if (v) out[f.key] = v
  })
  if (template && unitFieldOf(template)) out.quantityUnit = unitValueOf(item, template)
  return Object.keys(out).length ? out : undefined
}

/** unit code ('m', 'kg', 'ton') for a template unit value, used only to link a UnitOfMeasure row. */
const UNIT_CODE = { meter: 'm', kg: 'kg', ton: 'ton' }

export function buildPayload(state, { template, closed, isAr, t, units, sectorCategoryId, fallbackName }) {
  const unitIdFor = (item) => {
    const code = UNIT_CODE[unitValueOf(item, template)]
    return units?.find((u) => u.code?.toLowerCase() === code)?.id || undefined
  }
  const items = (closed ? state.items.slice(0, 1) : state.items).map((item) => ({
    categoryId: item.categoryId || sectorCategoryId,
    materialId: item.materialId || undefined,
    materialName: closed ? state.description.trim().slice(0, 200) : materialNameOf(item, template, isAr, t, fallbackName || t('wiz.itemFallback')),
    // free description of a closed-sector request (no template to carry it) goes to the optional specifications text
    specifications: closed ? `${state.description.trim()}\n${t('wiz.unitLine', { unit: unitLabel(item, template, isAr, t) })}` : undefined,
    quantity: Number(item.quantity),
    unitOfMeasureId: unitIdFor(item),
    specValues: closed ? undefined : cleanValues(item, template),
  }))
  return {
    title: state.title.trim(),
    targetCategoryId: items[0]?.categoryId,
    deliveryGovernorate: state.governorate,
    deliveryCity: state.city.trim() || state.governorate,
    closingDateUtc: addDays(Number(state.closingDays)).toISOString(),
    // end of the chosen day, so "needed by the closing day" is never earlier than the closing time
    requiredDeliveryDateUtc: state.neededBy ? new Date(`${state.neededBy}T23:59:59`).toISOString() : undefined,
    currency: 'EGP',
    notes: state.notes.trim() || undefined,
    publishImmediately: true,
    targetSupplierCompanyId: state.targetSupplierId || undefined,
    items,
  }
}

/* --------------------------------- draft -------------------------------- */

export function readDraft(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(DRAFT_KEY)
    if (!raw) return null
    const d = JSON.parse(raw)
    if (!d?.state || Date.now() - (d.savedAt || 0) > DRAFT_MAX_AGE_MS) return null
    return d.state
  } catch {
    return null
  }
}

export function isPristine(state) {
  const base = initialState()
  const it = state.items
  return !state.sectorId && it.length === 1 && !Object.keys(it[0].values || {}).length && !it[0].quantity
    && !state.description && !state.notes && !state.governorate && !state.city && !state.neededBy
    && Number(state.closingDays) === base.closingDays
}

export function writeDraft(state, storage = globalThis.localStorage) {
  try {
    if (isPristine(state)) storage?.removeItem(DRAFT_KEY)
    else storage?.setItem(DRAFT_KEY, JSON.stringify({ savedAt: Date.now(), state }))
  } catch { /* storage full or blocked: the draft is a convenience only */ }
}

export function clearDraft(storage = globalThis.localStorage) {
  try { storage?.removeItem(DRAFT_KEY) } catch { /* ignore */ }
}

/* --------------------- prefill from an earlier RFQ / product -------------- */

/** Root (sector) id of a category in the flat list. */
export function rootIdOf(flat, categoryId) {
  const byId = new Map((flat || []).map((c) => [c.id, c]))
  let cur = byId.get(categoryId)
  for (let d = 0; cur?.parentCategoryId && d < 32; d += 1) cur = byId.get(cur.parentCategoryId)
  return cur?.id || ''
}

/** Puts stored spec values on a wizard item; a select value that is not one of the options becomes the "Other" answer. */
export function applySpecValues(item, values, template) {
  item.values = { ...(values || {}) }
  ;(template?.fields || []).forEach((f) => {
    const v = item.values[f.key]
    if (f.type === 'select' && v && v !== UNSURE && !(f.options || []).some((o) => o.value === v && o.value !== OTHER)) {
      item.otherOn[f.key] = true
      if (v === OTHER) item.values[f.key] = ''
    }
  })
  return item
}

/** State copied from an earlier RFQ ("Repeat"): same items and place; fresh dates, title and no address. */
export function stateFromRfq(rfq, template, flat) {
  const items = (rfq.items || []).map((it) => {
    const item = newItem()
    item.categoryId = it.categoryId
    item.quantity = it.quantity != null ? String(it.quantity) : ''
    return applySpecValues(item, it.specValues, template)
  })
  const first = rfq.items?.[0]
  return {
    ...initialState(),
    step: 0,
    sectorId: rootIdOf(flat, first?.categoryId),
    items: items.length ? items : [newItem()],
    description: first?.specifications || first?.materialName || '',
    notes: rfq.notes || '',
    governorate: rfq.deliveryGovernorate || '',
    city: rfq.deliveryCity && rfq.deliveryCity !== rfq.deliveryGovernorate ? rfq.deliveryCity : '',
  }
}
