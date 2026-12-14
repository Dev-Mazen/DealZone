import { useRef, useState } from 'react'
import { Wand2 } from 'lucide-react'
import { useTranslation, getTranslation } from '../../hooks/useTranslation'

/**
 * Prototype-demo button placed inside a form. One click fills every empty field of
 * that form (inputs, selects, chip/card pickers) with sample data. It never submits
 * and never overwrites what the user typed.
 *
 * Scope = the closest [data-demo-scope], <form> or dialog around the button,
 * otherwise the page's <main>.
 *
 * On by default (prototype stage). Turn it off with VITE_DEMO_AUTOFILL=false at build
 * time, or per browser by opening any page with ?demo=0 (?demo=1 turns it back on).
 */
const STORAGE_KEY = 'dz_demo_autofill'

function isDemoEnabled() {
  try {
    const param = new URLSearchParams(window.location.search).get('demo')
    if (param === '1') localStorage.removeItem(STORAGE_KEY)
    if (param === '0') localStorage.setItem(STORAGE_KEY, '0')
    if (localStorage.getItem(STORAGE_KEY) === '0') return false
  } catch {
    /* storage unavailable */
  }
  return import.meta.env.VITE_DEMO_AUTOFILL !== 'false'
}

const SKIP_TYPES = new Set(['hidden', 'file', 'submit', 'button', 'reset', 'image', 'search', 'range', 'color'])

const isVisible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length)

function getScope(anchor) {
  return (
    anchor?.closest('[data-demo-scope], form, [role="dialog"]') ||
    anchor?.closest('main') ||
    document.querySelector('main') ||
    document.body
  )
}

function describe(el) {
  const label =
    (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent) ||
    el.closest('label')?.textContent ||
    el.getAttribute('aria-label') ||
    ''
  return [el.name, el.id, el.autocomplete, el.placeholder, label].join(' ').toLowerCase()
}

const has = (key, ...words) => words.some((w) => key.includes(w))
const pad = (n) => String(n).padStart(2, '0')
const rand = (digits) => Array.from({ length: digits }, () => Math.floor(Math.random() * 10)).join('')

function isoDate(daysAhead, min) {
  const d = new Date()
  d.setDate(d.getDate() + daysAhead)
  const value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  return min && value < min ? min : value
}

function numberFor(key, el) {
  let n = 10
  if (has(key, 'gsm', 'وزن')) n = 180
  else if (has(key, 'width', 'عرض')) n = 150
  else if (has(key, 'deposit', 'percent', 'مقدم', '%', 'نسبة')) n = 30
  else if (has(key, 'valid', 'صلاحية', 'days', 'أيام', 'يوم', 'lead')) n = 7
  else if (has(key, 'year', 'سنة', 'سنوات')) n = 8
  else if (has(key, 'moq', 'minimum', 'أدنى', 'حد')) n = 100
  else if (has(key, 'qty', 'quantity', 'كمية', 'الكمية')) n = 500
  else if (has(key, 'delivery', 'shipping', 'توصيل', 'شحن')) n = 250
  else if (has(key, 'price', 'سعر', 'cost', 'تكلفة', 'amount', 'مبلغ', 'value', 'قيمة')) n = 120
  else if (has(key, 'lat')) n = 30.0444
  else if (has(key, 'lng', 'lon')) n = 31.2357
  const min = el.min !== '' && el.min != null ? Number(el.min) : null
  const max = el.max !== '' && el.max != null ? Number(el.max) : null
  if (min != null && !Number.isNaN(min)) n = Math.max(n, min)
  if (max != null && !Number.isNaN(max)) n = Math.min(n, max)
  return String(n)
}

function valueFor(el, lang, ctx) {
  const key = describe(el)
  const tr = (k) => getTranslation(`demoFill.value.${k}`, lang)
  const type = (el.type || '').toLowerCase()
  const numeric = type === 'number' || el.inputMode === 'numeric' || el.inputMode === 'decimal'

  if (type === 'email' || has(key, 'email', 'بريد', 'e-mail')) return `demo.${ctx.stamp}@dealzone.test`
  if (type === 'password' || has(key, 'password', 'كلمة المرور', 'كلمة السر')) return 'Demo@12345'
  if (type === 'tel' || has(key, 'phone', 'mobile', 'whatsapp', 'موبايل', 'هاتف', 'تليفون', 'واتساب', 'رقم الجوال'))
    return `010${rand(8)}`
  if (type === 'date') return isoDate(14, el.min)
  if (type === 'datetime-local') return `${isoDate(14, el.min?.slice(0, 10))}T10:00`
  if (type === 'time') return '10:00'
  if (type === 'month') return isoDate(30).slice(0, 7)
  if (type === 'url' || has(key, 'url', 'link', 'رابط', 'لينك'))
    return has(key, 'location', 'live', 'map', 'موقع', 'خريطة')
      ? 'https://maps.google.com/?q=30.0444,31.2357'
      : 'https://example.com'
  if (has(key, 'national', 'قومي', 'بطاقة الرقم')) return `290010112${rand(5)}`
  if (has(key, 'otp', 'code', 'كود', 'رمز')) return '123456'
  if (numeric) return numberFor(key, el)
  if (has(key, 'tax', 'ضريب')) return `${rand(3)}-${rand(3)}-${rand(3)}`
  if (has(key, 'commercial', 'register', 'سجل')) return rand(6)
  if (has(key, 'plate', 'لوحة', 'لوحات')) return tr('plate')
  if (has(key, 'driver', 'سائق', 'السواق')) return tr('driver')
  if (has(key, 'company', 'شركة', 'الشركة', 'business')) return tr('company')
  if (has(key, 'first', 'الأول')) return tr('firstName')
  if (has(key, 'last', 'الأخير', 'العائلة')) return tr('lastName')
  if (has(key, 'name', 'اسم')) return tr('fullName')
  if (has(key, 'address', 'عنوان')) return tr('address')
  if (has(key, 'city', 'area', 'منطقة', 'مدينة', 'حي')) return tr('area')
  if (has(key, 'color', 'colour', 'لون')) return tr('color')
  if (has(key, 'fabric', 'قماش', 'material', 'خامة', 'نوع')) return tr('fabric')
  if (has(key, 'title', 'عنوان الطلب', 'subject', 'موضوع')) return tr('title')
  if (has(key, 'search', 'بحث')) return null
  if (type === 'number') return numberFor(key, el)
  if (el.tagName === 'TEXTAREA' || has(key, 'note', 'description', 'وصف', 'ملاحظ', 'تفاصيل', 'reason', 'سبب'))
    return tr('note')
  return tr('generic')
}

const nativeSetter = (el) =>
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')?.set

function setValue(el, value) {
  nativeSetter(el)?.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
  el.dispatchEvent(new Event('blur', { bubbles: true }))
}

/** One pass over the scope; returns how many fields were changed. */
function fillPass(scope, lang, ctx) {
  let changed = 0
  const fields = [...scope.querySelectorAll('input, textarea, select')].filter(
    (el) => !el.disabled && !el.readOnly && isVisible(el) && !el.closest('[data-demo-autofill]'),
  )
  const radioGroups = new Set()

  for (const el of fields) {
    const type = (el.type || '').toLowerCase()
    if (el.tagName === 'INPUT' && SKIP_TYPES.has(type)) continue

    if (el.tagName === 'SELECT') {
      if (el.multiple || el.value) continue
      const options = [...el.options].filter((o) => o.value && !o.disabled)
      const opt = options.find((o) => /cairo|القاهرة/i.test(o.textContent)) || options[0]
      if (opt) {
        setValue(el, opt.value)
        changed++
      }
      continue
    }

    if (type === 'radio') {
      const group = el.name || el.closest('fieldset, [role="radiogroup"]') || el
      if (radioGroups.has(group)) continue
      radioGroups.add(group)
      const siblings = el.name
        ? fields.filter((f) => f.type === 'radio' && f.name === el.name)
        : [el]
      if (!siblings.some((r) => r.checked)) {
        el.click()
        changed++
      }
      continue
    }

    if (type === 'checkbox') {
      const key = describe(el)
      const mustCheck = el.required || has(key, 'terms', 'agree', 'accept', 'الشروط', 'أوافق', 'موافق')
      if (mustCheck && !el.checked) {
        el.click()
        changed++
      }
      continue
    }

    if (el.value) continue
    const value = valueFor(el, lang, ctx)
    if (value == null) continue
    setValue(el, el.maxLength > 0 ? value.slice(0, el.maxLength) : value)
    changed++
  }
  return changed + pickChoices(scope)
}

// "Not sure" / "Other" style choices are skipped when a real option exists.
const VAGUE_CHOICE = /other|not sure|أخرى|اخرى|مش متأكد|غير محدد/i

/**
 * Tap-card / chip pickers (buttons with aria-pressed, or role="radio" with aria-checked):
 * in each group where nothing is chosen yet, choose the first real option.
 */
function pickChoices(scope) {
  let changed = 0
  const groups = new Map()
  const chips = scope.querySelectorAll(
    'button[aria-pressed], [role="radio"][aria-checked], [role="checkbox"][aria-checked]',
  )
  for (const el of chips) {
    if (el.disabled || !isVisible(el) || el.closest('[data-demo-autofill], nav')) continue
    const parent = el.closest('[role="radiogroup"], [role="group"]') || el.parentElement
    if (!groups.has(parent)) groups.set(parent, [])
    groups.get(parent).push(el)
  }
  for (const items of groups.values()) {
    const isChosen = (el) =>
      el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-checked') === 'true'
    if (items.some(isChosen)) continue
    const target = items.find((el) => !VAGUE_CHOICE.test(el.textContent || el.getAttribute('aria-label') || '')) || items[0]
    target.click()
    changed++
  }
  return changed
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

export default function DemoFillButton({ className = '' }) {
  const { t, language } = useTranslation()
  const [enabled] = useState(isDemoEnabled)
  const [busy, setBusy] = useState(false)
  const ref = useRef(null)

  if (!enabled) return null

  const handleFill = async () => {
    setBusy(true)
    const ctx = { stamp: Date.now().toString(36) }
    // Several passes: choosing a sector/category often reveals more fields.
    for (let i = 0; i < 4; i++) {
      const changed = fillPass(getScope(ref.current), language, ctx)
      if (!changed && i > 0) break
      await wait(450)
    }
    setBusy(false)
  }

  return (
    <div ref={ref} data-demo-autofill className={`flex justify-end print:hidden ${className}`}>
      <button
        type="button"
        onClick={handleFill}
        disabled={busy}
        title={t('demoFill.hint')}
        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full border border-dashed border-[#1266D6] bg-[#EAF4FF] text-[#1266D6] text-xs font-bold hover:bg-[#1266D6] hover:text-white disabled:opacity-70 transition-colors"
      >
        <Wand2 size={14} aria-hidden="true" />
        {busy ? t('demoFill.filling') : t('demoFill.button')}
      </button>
    </div>
  )
}
