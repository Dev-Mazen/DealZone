import { useState, useMemo, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Link, Navigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Package,
  Plus,
  Edit2,
  Archive,
  Copy,
  Layers,
  ArrowRight,
  ArrowLeft,
  ShieldAlert,
  Search,
  X,
  Eye,
  AlertTriangle,
  Info,
  ChevronDown,
  AlertCircle,
} from 'lucide-react'
import { catalogService } from '../../shared/api/services/catalogService'
import { useTranslation } from '../../hooks/useTranslation'
import { useUnitLabel } from '../../hooks/useLabels'
import { useFormat } from '../../hooks/useFormat'
import { usePermissions } from '../../hooks/usePermissions'
import { useAuthStore } from '../../store/authStore'
import { useToast } from '../../hooks/useToast'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import { ConfirmModal } from '../../components/ui/Modal'
import EmptyState from '../../components/ui/EmptyState'
import {
  FormField,
  TextField,
  TextArea,
  SelectField,
  NumberField,
} from '../../components/ui/FormControls'

const PRICING = { FIXED: 1, NEGOTIABLE: 2 }
const isFixedMode = (p) => p.pricingMode === PRICING.FIXED || p.pricingMode === 'Fixed'
const isActive = (p) => p.isActive !== false

const EMPTY_FORM = {
  categoryId: '',
  nameAr: '',
  nameEn: '',
  sku: '',
  unit: '',
  pricingMode: PRICING.FIXED,
  unitPrice: '',
  moq: '',
  stock: '',
  leadTime: '',
  specifications: '',
  descriptionAr: '',
  descriptionEn: '',
}

// أسماء حقول الـ API -> أسماء حقول الفورم (لعرض أخطاء السيرفر تحت الحقل الصح)
const SERVER_FIELD_MAP = {
  categoryid: 'categoryId',
  namear: 'nameAr',
  nameen: 'nameEn',
  sku: 'sku',
  unit: 'unit',
  pricingmode: 'pricingMode',
  unitprice: 'unitPrice',
  minimumorderquantity: 'moq',
  availablequantity: 'stock',
  deliveryleadtimedays: 'leadTime',
  specifications: 'specifications',
  descriptionar: 'descriptionAr',
  descriptionen: 'descriptionEn',
}

function parseServerErrors(err) {
  const raw = err?.problem?.errors || err?.response?.data?.errors
  const out = {}
  if (raw && typeof raw === 'object') {
    Object.entries(raw).forEach(([key, val]) => {
      const field = SERVER_FIELD_MAP[key.toLowerCase()]
      if (field) out[field] = Array.isArray(val) ? val[0] : String(val)
    })
  }
  return out
}

function validate(f, t) {
  const e = {}
  if (!f.categoryId) e.categoryId = t('اختر القطاع الصناعي', 'Select an industry category')

  const nameAr = f.nameAr.trim()
  if (nameAr.length < 3) e.nameAr = t('اسم المنتج بالعربية (3 أحرف على الأقل)', 'Arabic name is required (min 3 characters)')
  else if (nameAr.length > 200) e.nameAr = t('الاسم طويل جدًا (الحد 200 حرف)', 'Name is too long (max 200)')
  if (f.nameEn.trim().length > 200) e.nameEn = t('الاسم طويل جدًا (الحد 200 حرف)', 'Name is too long (max 200)')
  if (f.sku.trim().length > 50) e.sku = t('الكود طويل جدًا (الحد 50 حرف)', 'SKU is too long (max 50)')

  if (!f.unit) e.unit = t('اختر وحدة القياس', 'Select a unit')

  if (f.pricingMode === PRICING.FIXED) {
    const p = Number(f.unitPrice)
    if (f.unitPrice === '' || !(p > 0)) e.unitPrice = t('أدخل سعر وحدة أكبر من صفر', 'Enter a unit price greater than zero')
    else if (p > 1_000_000_000) e.unitPrice = t('السعر غير منطقي', 'Price is unrealistically high')
  }

  const moq = Number(f.moq)
  if (f.moq === '' || !(moq > 0)) e.moq = t('أدخل الحد الأدنى للطلب', 'Enter the minimum order quantity')

  if (f.stock !== '') {
    const s = Number(f.stock)
    if (!(s >= 0)) e.stock = t('المخزون لا يمكن أن يكون سالبًا', 'Stock cannot be negative')
    else if (f.moq !== '' && moq > s) e.moq = t('الحد الأدنى أكبر من المخزون المتاح', 'Minimum order exceeds available stock')
  }

  const lead = Number(f.leadTime)
  if (f.leadTime === '' || !Number.isInteger(lead) || lead < 1 || lead > 365)
    e.leadTime = t('مهلة التسليم من 1 إلى 365 يومًا', 'Lead time must be 1 to 365 days')

  if (f.specifications.length > 2000) e.specifications = t('المواصفات أطول من 2000 حرف', 'Specifications exceed 2000 characters')
  if (f.descriptionAr.length > 2000) e.descriptionAr = t('الوصف أطول من 2000 حرف', 'Description exceeds 2000 characters')
  if (f.descriptionEn.length > 2000) e.descriptionEn = t('الوصف أطول من 2000 حرف', 'Description exceeds 2000 characters')
  return e
}

function buildInitial(editing, preset, categories) {
  if (editing) {
    return {
      categoryId: editing.categoryId || '',
      nameAr: editing.nameAr || '',
      nameEn: editing.nameEn || '',
      sku: editing.sku || '',
      unit: editing.unit || '',
      pricingMode: isFixedMode(editing) ? PRICING.FIXED : PRICING.NEGOTIABLE,
      unitPrice: editing.unitPrice != null ? String(editing.unitPrice) : '',
      moq: editing.minimumOrderQuantity != null ? String(editing.minimumOrderQuantity) : '',
      stock: editing.availableQuantity != null ? String(editing.availableQuantity) : '',
      leadTime: editing.deliveryLeadTimeDays != null ? String(editing.deliveryLeadTimeDays) : '',
      specifications: editing.specifications || '',
      descriptionAr: editing.descriptionAr || '',
      descriptionEn: editing.descriptionEn || '',
    }
  }
  const base = { ...EMPTY_FORM, ...(preset || {}) }
  if (!base.categoryId && categories.length === 1) base.categoryId = categories[0].id
  return base
}

const fieldCls = 'text-[11px] text-slate-400'

/* -------------------------------------------------------------------------- */
/*                              Live preview card                             */
/* -------------------------------------------------------------------------- */

function ProductPreview({ form, categoryLabel, unitLabel, supplierName, isAr, nf }) {
  const fmt = useFormat()
  const t = (ar, en) => (isAr ? ar : en)
  const fixed = form.pricingMode === PRICING.FIXED
  const price = Number(form.unitPrice)
  const hasPrice = fixed && price > 0
  const name = (isAr ? form.nameAr : form.nameEn || form.nameAr).trim()

  return (
    <article className="bg-white rounded-3xl border border-slate-200/80 p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2 mb-3">
        {categoryLabel ? (
          <span className="text-xs font-bold text-[#1266D6] bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-100 truncate">{categoryLabel}</span>
        ) : (
          <span className="h-5 w-20 rounded-full bg-slate-100" />
        )}
        <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border shrink-0 ${fixed ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : 'text-amber-700 bg-amber-50 border-amber-200'}`}>
          {fixed ? t('سعر محدد', 'Fixed price') : t('قابل للتفاوض', 'Negotiable')}
        </span>
      </div>

      {supplierName && (
        <div className="mb-2 text-xs bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-200 text-[#06245B] font-semibold truncate">
          {supplierName}
        </div>
      )}

      <h3 className={`font-bold text-base leading-snug mb-2 ${name ? 'text-[#06245B]' : 'text-slate-300'}`}>
        {name || t('اسم المنتج يظهر هنا', 'Product name appears here')}
      </h3>

      <div className="mb-3 p-3 bg-[#EAF4FF]/50 rounded-2xl border border-[#1266D6]/10 flex items-center justify-between gap-2">
        <span className="text-xs text-slate-500">{fixed ? t('سعر الوحدة', 'Unit price') : t('التسعير', 'Pricing')}</span>
        {hasPrice ? (
          <span className="font-extrabold text-[#06245B] text-base">
            {fmt.currency(price)}
            {unitLabel && <span className="font-normal text-xs text-slate-400"> / {unitLabel}</span>}
          </span>
        ) : fixed ? (
          <span className="text-xs text-slate-300">{t('السعر يظهر هنا', 'Price appears here')}</span>
        ) : (
          <span className="text-xs font-bold text-amber-700">{t('السعر عند الطلب', 'Price on request')}</span>
        )}
      </div>

      {form.specifications.trim() && (
        <p className="text-xs text-slate-500 leading-relaxed mb-3 line-clamp-3 p-3 rounded-2xl bg-slate-50 border border-slate-100">{form.specifications}</p>
      )}

      <div className="pt-3 border-t border-slate-100 text-xs text-slate-400 space-y-0.5">
        {Number(form.moq) > 0 && (
          <div>
            {t('الحد الأدنى: ', 'MOQ: ')}
            <strong className="text-slate-700">{nf.format(Number(form.moq))} {unitLabel}</strong>
          </div>
        )}
        {Number(form.leadTime) > 0 && (
          <div className="text-[10px]">{t(`مهلة التسليم: ${form.leadTime} يوم`, `Lead time: ${form.leadTime} days`)}</div>
        )}
      </div>
    </article>
  )
}

/* -------------------------------------------------------------------------- */
/*                               Form side panel                              */
/* -------------------------------------------------------------------------- */

function Section({ number, title, subtitle, children }) {
  return (
    <section className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
      <header className="flex items-start gap-3">
        <span className="w-7 h-7 rounded-lg bg-[#EAF4FF] text-[#1266D6] text-sm font-extrabold flex items-center justify-center shrink-0">{number}</span>
        <div>
          <h3 className="text-sm font-extrabold text-[#06245B]">{title}</h3>
          {subtitle && <p className={`${fieldCls} mt-0.5`}>{subtitle}</p>}
        </div>
      </header>
      {children}
    </section>
  )
}

function Counter({ value, max }) {
  return <span className="block text-end text-[10px] text-slate-400 mt-0.5">{value.length}/{max}</span>
}

function ProductDrawer({ editing, preset, categories, units, isAr, supplierName, onClose, onSaved }) {
  const t = (ar, en) => (isAr ? ar : en)
  const fmt = useFormat()
  const nf = useMemo(() => ({ format: fmt.number }), [fmt])

  const [initial] = useState(() => buildInitial(editing, preset, categories))

  const [form, setForm] = useState(initial)
  const [touched, setTouched] = useState({})
  const [submitted, setSubmitted] = useState(false)
  const [serverErrors, setServerErrors] = useState({})
  const [formError, setFormError] = useState(null)
  const [discardOpen, setDiscardOpen] = useState(false)
  const [descOpen, setDescOpen] = useState(!!(initial.descriptionAr || initial.descriptionEn))
  const addAnotherRef = useRef(false)

  const queryClient = useQueryClient()
  const dirty = JSON.stringify(form) !== JSON.stringify(initial)

  const unitOptions = useMemo(() => {
    const base = units.map((u) => ({ value: u.code, label: isAr ? u.nameAr || u.code : u.nameEn || u.nameAr || u.code }))
    if (editing?.unit && !base.some((o) => o.value === editing.unit)) base.push({ value: editing.unit, label: editing.unit })
    return base
  }, [units, editing, isAr])

  const unitObj = units.find((u) => u.code === form.unit)
  const unitLabel = unitObj ? (isAr ? unitObj.symbolAr || unitObj.nameAr : unitObj.symbolEn || unitObj.nameEn) || unitObj.code : form.unit
  const category = categories.find((c) => c.id === form.categoryId)
  const categoryLabel = category ? (isAr ? category.nameAr : category.nameEn || category.nameAr) : ''

  const errors = useMemo(() => validate(form, t), [form, isAr]) // eslint-disable-line react-hooks/exhaustive-deps
  const err = (k) => serverErrors[k] || (touched[k] || submitted ? errors[k] : undefined)
  const touch = (k) => setTouched((s) => (s[k] ? s : { ...s, [k]: true }))
  const setField = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }))
    if (serverErrors[k]) setServerErrors((s) => { const n = { ...s }; delete n[k]; return n })
  }
  const bind = (k) => ({ id: `pf-${k}`, invalid: !!err(k), onBlur: () => touch(k) })

  /* ---------- mutations ---------- */
  const onSaveError = (e) => {
    const fieldErrors = parseServerErrors(e)
    setServerErrors(fieldErrors)
    setFormError(
      Object.keys(fieldErrors).length
        ? t('راجع الحقول المحددة', 'Please review the highlighted fields')
        : e?.problem?.detail || e?.response?.data?.detail || t('تعذّر حفظ المنتج. حاول مرة أخرى.', 'Could not save the product. Please try again.')
    )
  }
  const createMutation = useMutation({
    mutationFn: (data) => catalogService.createProduct(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['catalog'] })
      onSaved({ editing: false, addAnother: addAnotherRef.current, form })
    },
    onError: onSaveError,
  })
  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => catalogService.updateProduct(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['catalog'] })
      onSaved({ editing: true, addAnother: false, form })
    },
    onError: onSaveError,
  })
  const isSaving = createMutation.isPending || updateMutation.isPending

  const submit = (addAnother = false) => {
    if (isSaving) return
    addAnotherRef.current = addAnother
    setSubmitted(true)
    setFormError(null)

    const first = Object.keys(errors)[0]
    if (first) {
      document.getElementById(`pf-${first}`)?.focus()
      return
    }

    const fixed = form.pricingMode === PRICING.FIXED
    const payload = {
      categoryId: form.categoryId,
      nameAr: form.nameAr.trim(),
      nameEn: form.nameEn.trim() || undefined,
      sku: form.sku.trim() || undefined,
      pricingMode: form.pricingMode,
      unitPrice: fixed ? Number(form.unitPrice) : null,
      unit: form.unit,
      minimumOrderQuantity: Number(form.moq),
      availableQuantity: form.stock === '' ? undefined : Number(form.stock),
      deliveryLeadTimeDays: Number(form.leadTime),
      specifications: form.specifications.trim() || undefined,
      descriptionAr: form.descriptionAr.trim() || undefined,
      descriptionEn: form.descriptionEn.trim() || undefined,
    }
    if (editing) updateMutation.mutate({ id: editing.id, data: payload })
    else createMutation.mutate(payload)
  }

  const requestClose = () => {
    if (isSaving) return
    if (dirty) setDiscardOpen(true)
    else onClose()
  }

  /* ---------- scroll lock, Escape, initial focus ---------- */
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const id = setTimeout(() => {
      const target = initial.categoryId ? 'pf-nameAr' : 'pf-categoryId'
      document.getElementById(target)?.focus()
    }, 80)
    return () => {
      document.body.style.overflow = prev
      clearTimeout(id)
    }
  }, [initial])

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      if (discardOpen) setDiscardOpen(false)
      else requestClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }) // يتحدّث مع كل render عشان يشوف آخر حالة dirty

  const fixed = form.pricingMode === PRICING.FIXED
  const moqValue = Number(form.moq) * Number(form.unitPrice)
  const showMoqValue = fixed && moqValue > 0
  const title = editing ? t('تعديل المنتج', 'Edit product') : t('منتج جديد', 'New product')

  const drawer = (
    <div className="fixed inset-0 z-[1100] flex justify-end" dir={isAr ? 'rtl' : 'ltr'} role="dialog" aria-modal="true" aria-labelledby="pf-title">
      <div className="absolute inset-0 bg-[#06245B]/55 backdrop-blur-sm" onMouseDown={requestClose} aria-hidden="true" />

      <div className="relative h-full w-full lg:max-w-5xl bg-[#F4F7FB] flex flex-col shadow-2xl animate-fade-in">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 id="pf-title" className="text-lg font-extrabold text-[#06245B]">{title}</h2>
            <p className="text-xs text-slate-500 truncate">
              {editing
                ? t('التعديلات تظهر للمشترين فورًا. الصفقات القائمة لا تتأثر.', 'Changes appear to buyers immediately. Existing deals are not affected.')
                : t('املأ الأقسام الأربعة وراجع المعاينة قبل النشر.', 'Fill in the four sections and check the preview before publishing.')}
            </p>
          </div>
          <button
            type="button"
            onClick={requestClose}
            disabled={isSaving}
            className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors disabled:opacity-50"
            aria-label={t('إغلاق', 'Close')}
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <form
          onSubmit={(e) => { e.preventDefault(); submit(false) }}
          noValidate
          className="flex-1 overflow-y-auto"
        >
          <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-5 gap-6">
            {/* Form column */}
            <div className="lg:col-span-3 space-y-5">
              {formError && (
                <div role="alert" className="flex items-start gap-2 p-3 text-xs bg-red-50 text-red-700 border border-red-200 rounded-xl">
                  <AlertCircle size={15} className="mt-0.5 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <Section number="1" title={t('المعلومات الأساسية', 'Basic information')}>
                <FormField
                  id="pf-categoryId"
                  label={t('القطاع الصناعي', 'Industry category')}
                  required
                  error={err('categoryId')}
                  helper={editing ? t('لا يمكن تغيير القطاع بعد النشر', 'Category cannot be changed after publishing') : undefined}
                >
                  <SelectField
                    {...bind('categoryId')}
                    value={form.categoryId}
                    onChange={(e) => setField('categoryId', e.target.value)}
                    disabled={!!editing || isSaving}
                    placeholder={t('اختر القطاع...', 'Select category...')}
                    options={categories.map((c) => ({ value: c.id, label: isAr ? c.nameAr : c.nameEn || c.nameAr }))}
                  />
                </FormField>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField id="pf-nameAr" label={t('اسم المنتج بالعربية', 'Product name (Arabic)')} required error={err('nameAr')}>
                    <TextField
                      {...bind('nameAr')}
                      value={form.nameAr}
                      onChange={(e) => setField('nameAr', e.target.value)}
                      maxLength={200}
                      disabled={isSaving}
                      placeholder={t('مثال: حديد تسليح عالي المقاومة', 'e.g. High-strength rebar')}
                    />
                  </FormField>
                  <FormField id="pf-nameEn" label={t('اسم المنتج بالإنجليزية', 'Product name (English)')} optional error={err('nameEn')}>
                    <TextField
                      {...bind('nameEn')}
                      dir="ltr"
                      value={form.nameEn}
                      onChange={(e) => setField('nameEn', e.target.value)}
                      maxLength={200}
                      disabled={isSaving}
                      placeholder={t('قماش جيرسيه قطن', 'Cotton jersey fabric')}
                    />
                  </FormField>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField id="pf-unit" label={t('وحدة القياس والبيع', 'Unit of measure')} required error={err('unit')}>
                    <SelectField
                      {...bind('unit')}
                      value={form.unit}
                      onChange={(e) => setField('unit', e.target.value)}
                      disabled={isSaving}
                      placeholder={t('اختر الوحدة...', 'Select unit...')}
                      options={unitOptions}
                    />
                  </FormField>
                  <FormField
                    id="pf-sku"
                    label={t('كود الصنف (SKU)', 'SKU')}
                    optional
                    error={err('sku')}
                    helper={editing ? t('لا يمكن تغييره بعد النشر', 'Cannot be changed after publishing') : t('كودك الداخلي لتتبع المنتج', 'Your internal product code')}
                  >
                    <TextField
                      {...bind('sku')}
                      dir="ltr"
                      value={form.sku}
                      onChange={(e) => setField('sku', e.target.value)}
                      maxLength={50}
                      disabled={!!editing || isSaving}
                      placeholder="COT-JER-180"
                    />
                  </FormField>
                </div>
              </Section>

              <Section number="2" title={t('التسعير', 'Pricing')} subtitle={t('اختر كيف يشتري المشترون هذا المنتج', 'Choose how buyers purchase this product')}>
                <div role="radiogroup" aria-label={t('طريقة التسعير', 'Pricing mode')} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    [PRICING.FIXED, t('سعر ثابت', 'Fixed price'), t('شراء فوري أو تفاوض', 'Buy now or negotiate'), 'border-[#1266D6] bg-blue-50 text-[#06245B] ring-1 ring-[#1266D6]/30'],
                    [PRICING.NEGOTIABLE, t('قابل للتفاوض', 'Negotiable'), t('عروض أسعار فقط، بدون شراء فوري', 'Offers only, no instant purchase'), 'border-amber-500 bg-amber-50 text-amber-900 ring-1 ring-amber-300'],
                  ].map(([val, label, sub, activeCls]) => (
                    <button
                      key={val}
                      type="button"
                      role="radio"
                      aria-checked={form.pricingMode === val}
                      disabled={isSaving}
                      onClick={() => setField('pricingMode', val)}
                      className={`p-3.5 rounded-xl border text-start transition-colors ${form.pricingMode === val ? activeCls : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300'}`}
                    >
                      <span className="block text-sm font-bold">{label}</span>
                      <span className="block text-xs opacity-80 mt-0.5">{sub}</span>
                    </button>
                  ))}
                </div>

                {fixed && (
                  <FormField
                    id="pf-unitPrice"
                    label={t('سعر الوحدة', 'Unit price')}
                    required
                    error={err('unitPrice')}
                    helper={t('السعر قبل ضريبة القيمة المضافة؛ تُضاف تلقائيًا عند الشراء', 'Price before VAT; VAT is added automatically at purchase')}
                  >
                    <NumberField
                      {...bind('unitPrice')}
                      value={form.unitPrice}
                      onChange={(v) => setField('unitPrice', v)}
                      min={0.01}
                      step={1}
                      decimals={2}
                      suffix={unitLabel ? `${fmt.currencyLabel()} / ${unitLabel}` : fmt.currencyLabel()}
                      placeholder="0.00"
                      disabled={isSaving}
                    />
                  </FormField>
                )}
              </Section>

              <Section number="3" title={t('الكميات والتسليم', 'Quantities & delivery')}>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <FormField id="pf-moq" label={t('الحد الأدنى للطلب', 'Minimum order')} required error={err('moq')}>
                    <NumberField {...bind('moq')} value={form.moq} onChange={(v) => setField('moq', v)} min={0.01} step={1} decimals={2} suffix={unitLabel || undefined} disabled={isSaving} />
                  </FormField>
                  <FormField id="pf-stock" label={t('المخزون المتاح', 'Available stock')} optional error={err('stock')} helper={t('اتركه فارغًا لو غير محدد', 'Leave empty if not tracked')}>
                    <NumberField {...bind('stock')} value={form.stock} onChange={(v) => setField('stock', v)} min={0} step={1} decimals={2} suffix={unitLabel || undefined} disabled={isSaving} />
                  </FormField>
                  <FormField id="pf-leadTime" label={t('مهلة التسليم', 'Lead time')} required error={err('leadTime')}>
                    <NumberField {...bind('leadTime')} value={form.leadTime} onChange={(v) => setField('leadTime', v)} min={1} max={365} step={1} decimals={0} suffix={t('يوم', 'days')} disabled={isSaving} />
                  </FormField>
                </div>
                {showMoqValue && (
                  <p className="flex items-center gap-1.5 text-xs text-slate-500 bg-slate-50 border border-slate-100 rounded-xl px-3 py-2">
                    <Info size={13} className="text-[#1266D6] shrink-0" />
                    {t(`قيمة أقل طلب ممكن: ${fmt.currency(moqValue)} (قبل الضريبة)`, `Smallest possible order: ${fmt.currency(moqValue)} (before VAT)`)}
                  </p>
                )}
              </Section>

              <Section number="4" title={t('التفاصيل', 'Details')} subtitle={t('كل ما يساعد المشتري على قرار الشراء', 'Anything that helps the buyer decide')}>
                <FormField id="pf-specifications" label={t('المواصفات الفنية والشهادات', 'Technical specifications')} optional error={err('specifications')}>
                  <TextArea
                    {...bind('specifications')}
                    rows={4}
                    value={form.specifications}
                    onChange={(e) => setField('specifications', e.target.value)}
                    maxLength={2000}
                    disabled={isSaving}
                    placeholder={t('الدرجة، المقاسات، النقاء، شهادات المطابقة (ASTM/ISO)...', 'Grade, dimensions, purity, conformity certificates (ASTM/ISO)...')}
                  />
                  <Counter value={form.specifications} max={2000} />
                </FormField>

                <button
                  type="button"
                  onClick={() => setDescOpen((o) => !o)}
                  aria-expanded={descOpen}
                  className="flex items-center gap-1.5 text-xs font-bold text-[#1266D6] hover:text-[#06245B]"
                >
                  <ChevronDown size={14} className={`transition-transform ${descOpen ? 'rotate-180' : ''}`} />
                  {descOpen ? t('إخفاء الوصف التفصيلي', 'Hide detailed description') : t('إضافة وصف تفصيلي (اختياري)', 'Add a detailed description (optional)')}
                </button>

                {descOpen && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField id="pf-descriptionAr" label={t('الوصف بالعربية', 'Description (Arabic)')} optional error={err('descriptionAr')}>
                      <TextArea {...bind('descriptionAr')} rows={4} value={form.descriptionAr} onChange={(e) => setField('descriptionAr', e.target.value)} maxLength={2000} disabled={isSaving} />
                      <Counter value={form.descriptionAr} max={2000} />
                    </FormField>
                    <FormField id="pf-descriptionEn" label={t('الوصف بالإنجليزية', 'Description (English)')} optional error={err('descriptionEn')}>
                      <TextArea {...bind('descriptionEn')} dir="ltr" rows={4} value={form.descriptionEn} onChange={(e) => setField('descriptionEn', e.target.value)} maxLength={2000} disabled={isSaving} />
                      <Counter value={form.descriptionEn} max={2000} />
                    </FormField>
                  </div>
                )}
              </Section>
            </div>

            {/* Live preview */}
            <aside className="hidden lg:block lg:col-span-2">
              <div className="sticky top-0 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
                  <Eye size={14} />
                  {t('معاينة: كده هيظهر للمشتري', 'Preview: how buyers will see it')}
                </div>
                <ProductPreview form={form} categoryLabel={categoryLabel} unitLabel={unitLabel} supplierName={supplierName} isAr={isAr} nf={nf} />
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {t('المعاينة تقريبية لشكل بطاقة المنتج في السوق.', "The preview approximates the product card in the marketplace.")}
                </p>
              </div>
            </aside>
          </div>
        </form>

        {/* Sticky footer */}
        <div className="px-5 sm:px-6 py-3.5 bg-white border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 shrink-0">
          <span className="text-xs text-slate-400 hidden sm:block">
            {dirty ? t('لديك تغييرات غير محفوظة', 'You have unsaved changes') : ''}
          </span>
          <div className="flex flex-col-reverse sm:flex-row gap-2">
            <Button type="button" variant="ghost" size="md" onClick={requestClose} disabled={isSaving}>
              {t('إلغاء', 'Cancel')}
            </Button>
            {!editing && (
              <Button type="button" variant="outline" size="md" onClick={() => submit(true)} disabled={isSaving}>
                {t('نشر وإضافة منتج آخر', 'Publish & add another')}
              </Button>
            )}
            <Button type="button" variant="primary" size="md" loading={isSaving} onClick={() => submit(false)}>
              {editing ? t('حفظ التعديلات', 'Save changes') : t('نشر المنتج', 'Publish product')}
            </Button>
          </div>
        </div>

        {/* Discard confirm */}
        {discardOpen && (
          <div className="absolute inset-0 z-10 flex items-center justify-center p-4 bg-[#06245B]/50" onMouseDown={() => setDiscardOpen(false)}>
            <div role="alertdialog" aria-modal="true" aria-labelledby="pf-discard" className="w-full max-w-sm bg-white rounded-2xl p-5 shadow-2xl space-y-4" onMouseDown={(e) => e.stopPropagation()}>
              <h3 id="pf-discard" className="font-extrabold text-[#06245B] flex items-center gap-2">
                <AlertTriangle size={18} className="text-amber-500" />
                {t('تجاهل التغييرات؟', 'Discard changes?')}
              </h3>
              <p className="text-sm text-slate-500">{t('لم تحفظ ما كتبته. لو أغلقت الآن سيضيع.', 'You have not saved what you entered. It will be lost if you close now.')}</p>
              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" onClick={() => setDiscardOpen(false)}>{t('متابعة التعديل', 'Keep editing')}</Button>
                <Button variant="danger" size="sm" onClick={onClose}>{t('تجاهل وإغلاق', 'Discard')}</Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )

  return createPortal(drawer, document.body)
}

/* -------------------------------------------------------------------------- */
/*                                    Page                                    */
/* -------------------------------------------------------------------------- */

function ProductCardSkeleton() {
  return (
    <div className="bg-white rounded-3xl border border-slate-200/80 p-5 space-y-4 animate-pulse">
      <div className="h-5 w-24 bg-slate-200 rounded-full" />
      <div className="h-6 w-3/4 bg-slate-200 rounded" />
      <div className="h-20 bg-slate-100 rounded-2xl" />
      <div className="h-8 bg-slate-100 rounded" />
    </div>
  )
}

export default function SupplierProductsPage() {
  const unitLabel = useUnitLabel()
  const { language } = useTranslation()
  const isAr = language === 'ar'
  const t = (ar, en) => (isAr ? ar : en)
  const toast = useToast()
  const queryClient = useQueryClient()
  const { isSupplier, isVerified } = usePermissions()
  const user = useAuthStore((s) => s.user)
  const myCompanyId = user?.company?.id
  const supplierName = user?.company?.tradeName || user?.company?.legalName

  const [drawer, setDrawer] = useState({ open: false, key: 0, editing: null, preset: null })
  const [archiveTarget, setArchiveTarget] = useState(null)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('active')
  const [pricing, setPricing] = useState('all')
  const [sort, setSort] = useState('newest')

  const fmt = useFormat()
  const nf = useMemo(() => ({ format: fmt.number }), [fmt])

  const { data: categories } = useQuery({
    queryKey: ['catalog', 'categories'],
    queryFn: () => catalogService.getCategories(),
    staleTime: 60_000,
  })
  const { data: units } = useQuery({
    queryKey: ['catalog', 'units'],
    queryFn: () => catalogService.getUnits(),
    staleTime: 5 * 60_000,
  })
  const { data: productsData, isLoading, isError, refetch } = useQuery({
    queryKey: ['catalog', 'my-products'],
    queryFn: () => catalogService.getMyProducts({ pageSize: 100 }),
    enabled: !!myCompanyId && isSupplier,
    staleTime: 10_000,
  })

  const allowedCategories = useMemo(() => (categories || []).filter((c) => c.isMarketplaceAllowed ?? true), [categories])
  const unitList = units || []
  const products = useMemo(() => productsData?.items || [], [productsData])

  const counts = useMemo(() => {
    const active = products.filter(isActive).length
    return { all: products.length, active, archived: products.length - active }
  }, [products])

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase()
    let list = products.filter((p) => {
      if (status === 'active' && !isActive(p)) return false
      if (status === 'archived' && isActive(p)) return false
      if (pricing === 'fixed' && !isFixedMode(p)) return false
      if (pricing === 'negotiable' && isFixedMode(p)) return false
      if (!needle) return true
      return [p.nameAr, p.nameEn, p.sku].some((v) => v && String(v).toLowerCase().includes(needle))
    })
    const byName = (a, b) => (a.nameAr || '').localeCompare(b.nameAr || '', 'ar')
    const priceOf = (p, empty) => (isFixedMode(p) && p.unitPrice != null ? Number(p.unitPrice) : empty)
    list = [...list].sort((a, b) => {
      if (sort === 'name') return byName(a, b)
      if (sort === 'priceAsc') return priceOf(a, Infinity) - priceOf(b, Infinity)
      if (sort === 'priceDesc') return priceOf(b, -Infinity) - priceOf(a, -Infinity)
      return new Date(b.createdAtUtc || 0) - new Date(a.createdAtUtc || 0)
    })
    return list
  }, [products, q, status, pricing, sort])

  const archiveMutation = useMutation({
    mutationFn: (id) => catalogService.deleteProduct(id),
    onSuccess: () => {
      toast.info(t('تمت أرشفة المنتج وإزالته من السوق', 'Product archived and unlisted'))
      setArchiveTarget(null)
      queryClient.invalidateQueries({ queryKey: ['catalog'] })
    },
    onError: (e) => toast.error(e?.problem?.detail || t('تعذّرت الأرشفة', 'Could not archive the product')),
  })

  const openCreate = (preset = null) => setDrawer((d) => ({ open: true, key: d.key + 1, editing: null, preset }))
  const openEdit = (p) => setDrawer((d) => ({ open: true, key: d.key + 1, editing: p, preset: null }))
  const duplicate = (p) =>
    openCreate({
      categoryId: p.categoryId || '',
      nameAr: p.nameAr || '',
      nameEn: p.nameEn || '',
      unit: p.unit || '',
      pricingMode: isFixedMode(p) ? PRICING.FIXED : PRICING.NEGOTIABLE,
      unitPrice: p.unitPrice != null ? String(p.unitPrice) : '',
      moq: p.minimumOrderQuantity != null ? String(p.minimumOrderQuantity) : '',
      leadTime: p.deliveryLeadTimeDays != null ? String(p.deliveryLeadTimeDays) : '',
      specifications: p.specifications || '',
    })
  const closeDrawer = () => setDrawer((d) => ({ ...d, open: false }))

  const handleSaved = ({ editing, addAnother, form }) => {
    toast.success(editing ? t('تم تحديث المنتج', 'Product updated') : t('تم نشر المنتج في السوق', 'Product published to the marketplace'))
    if (addAnother) {
      // نحتفظ بالقطاع والوحدة وطريقة التسعير ومهلة التسليم لتسريع إدخال منتجات متشابهة
      openCreate({ categoryId: form.categoryId, unit: form.unit, pricingMode: form.pricingMode, leadTime: form.leadTime })
    } else {
      closeDrawer()
    }
  }

  const resetFilters = () => { setQ(''); setStatus('all'); setPricing('all') }
  const hasFilters = q.trim() || pricing !== 'all' || status !== 'active'

  // بعد كل الـ Hooks
  if (!isSupplier) return <Navigate to="/marketplace" replace />

  const BackIcon = isAr ? ArrowRight : ArrowLeft
  const truncated = productsData?.totalCount != null && productsData.totalCount > products.length
  const statusTabs = [
    ['active', t('نشطة', 'Active'), counts.active],
    ['archived', t('مؤرشفة', 'Archived'), counts.archived],
    ['all', t('الكل', 'All'), counts.all],
  ]

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-[#1266D6] text-xs font-bold mb-2">
              <Layers size={14} />
              <span>{t('إدارة منتجات المورد', 'Supplier products')}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#06245B] tracking-tight">{t('منتجاتي في السوق', 'My marketplace products')}</h1>
            <p className="text-sm text-slate-500 mt-1 max-w-2xl">
              {t(
                'ما تنشره هنا يظهر للمشترين الموثقين، وهم من يشترون ويفاوضون. حسابك كمورد يعرض ويرد فقط.',
                'What you publish here is visible to verified buyers, who purchase and negotiate. Your supplier account lists and responds.'
              )}
            </p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <Button as={Link} to="/marketplace" variant="outline" size="md" icon={<BackIcon size={16} />}>
              {t('عرض السوق', 'View marketplace')}
            </Button>
            <Button variant="primary" size="md" icon={<Plus size={18} />} onClick={() => openCreate()} disabled={!isVerified}>
              {t('منتج جديد', 'New product')}
            </Button>
          </div>
        </div>
      </div>

      {!isVerified && (
        <div role="status" className="flex items-start gap-3 p-4 rounded-2xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
          <ShieldAlert size={18} className="mt-0.5 shrink-0 text-amber-600" />
          <p>
            {t('نشر المنتجات متاح بعد توثيق شركتك. ', 'Publishing products is available after your company is verified. ')}
            <Link to="/onboarding/verification" className="font-bold underline">{t('أكمل التوثيق', 'Complete verification')}</Link>
          </p>
        </div>
      )}

      {/* Toolbar */}
      {products.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3 sm:p-4 space-y-3">
          <div className="flex flex-col lg:flex-row gap-3 lg:items-center">
            <div className="relative flex-1">
              <Search size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t('ابحث بالاسم أو كود الصنف...', 'Search by name or SKU...')}
                aria-label={t('بحث في منتجاتي', 'Search my products')}
                className="w-full h-10 ps-9 pe-9 rounded-xl border border-slate-300 text-sm bg-white outline-none focus:border-[#1266D6] focus:ring-2 focus:ring-[#1266D6]/15"
              />
              {q && (
                <button type="button" onClick={() => setQ('')} aria-label={t('مسح البحث', 'Clear search')} className="absolute end-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-slate-400 hover:text-slate-600">
                  <X size={14} />
                </button>
              )}
            </div>

            <div role="tablist" aria-label={t('حالة المنتج', 'Product status')} className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-bold shrink-0">
              {statusTabs.map(([key, label, count]) => (
                <button
                  key={key}
                  role="tab"
                  aria-selected={status === key}
                  onClick={() => setStatus(key)}
                  className={`px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 ${status === key ? 'bg-white text-[#06245B] shadow-xs' : 'text-slate-500 hover:text-slate-800'}`}
                >
                  {label}
                  <span className="text-[10px] opacity-70">{nf.format(count)}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <select value={pricing} onChange={(e) => setPricing(e.target.value)} aria-label={t('نمط التسعير', 'Pricing mode')} className="h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold bg-white outline-none focus:border-[#1266D6]">
                <option value="all">{t('كل أنماط التسعير', 'All pricing')}</option>
                <option value="fixed">{t('سعر ثابت', 'Fixed price')}</option>
                <option value="negotiable">{t('قابل للتفاوض', 'Negotiable')}</option>
              </select>
              <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label={t('الترتيب', 'Sort')} className="h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold bg-white outline-none focus:border-[#1266D6]">
                <option value="newest">{t('الأحدث', 'Newest')}</option>
                <option value="name">{t('الاسم', 'Name')}</option>
                <option value="priceAsc">{t('السعر: الأقل أولًا', 'Price: low to high')}</option>
                <option value="priceDesc">{t('السعر: الأعلى أولًا', 'Price: high to low')}</option>
              </select>
            </div>
          </div>
          <p className="text-xs text-slate-400" aria-live="polite">
            {t(`${nf.format(visible.length)} منتج`, `${nf.format(visible.length)} products`)}
          </p>
        </div>
      )}

      {/* List */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => <ProductCardSkeleton key={i} />)}
        </div>
      ) : isError ? (
        <div className="bg-white rounded-3xl p-12 border border-red-200 text-center space-y-4">
          <AlertCircle size={36} className="mx-auto text-red-500" />
          <p className="text-sm text-slate-600">{t('تعذّر تحميل منتجاتك.', 'Could not load your products.')}</p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>{t('إعادة المحاولة', 'Retry')}</Button>
        </div>
      ) : products.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 border border-slate-200/80 text-center">
          <EmptyState
            icon={Package}
            title={t('لم تنشر أي منتجات بعد', 'No products listed yet')}
            description={t('انشر أول منتج ليظهر للمشترين في السوق الصناعي.', 'Publish your first product so buyers can find it in the marketplace.')}
            action={isVerified && <Button variant="primary" size="sm" icon={<Plus size={16} />} onClick={() => openCreate()}>{t('نشر أول منتج', 'Publish your first product')}</Button>}
          />
        </div>
      ) : visible.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 border border-slate-200/80 text-center">
          <EmptyState
            icon={Search}
            title={t('لا توجد نتائج', 'No results')}
            description={t('جرّب تعديل البحث أو الفلاتر.', 'Try adjusting your search or filters.')}
            action={hasFilters ? <Button variant="outline" size="sm" onClick={resetFilters}>{t('عرض كل المنتجات', 'Show all products')}</Button> : null}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {visible.map((p) => {
            const fixed = isFixedMode(p)
            const active = isActive(p)
            const category = isAr ? p.categoryNameAr || p.categoryNameEn : p.categoryNameEn || p.categoryNameAr
            const noStock = p.availableQuantity != null && Number(p.availableQuantity) <= 0
            const lowStock = !noStock && p.availableQuantity != null && Number(p.availableQuantity) < Number(p.minimumOrderQuantity)

            return (
              <article
                key={p.id}
                className={`bg-white rounded-3xl border border-slate-200/80 p-5 flex flex-col justify-between hover:border-[#1266D6] hover:shadow-md transition-all ${active ? '' : 'opacity-70'}`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    {category ? (
                      <span className="text-xs font-bold text-[#1266D6] bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-100 truncate">{category}</span>
                    ) : <span />}
                    <div className="flex items-center gap-1.5 shrink-0">
                      {!active && <Badge variant="navy">{t('مؤرشف', 'Archived')}</Badge>}
                      <Badge variant={fixed ? 'success' : 'warning'}>{fixed ? t('سعر ثابت', 'Fixed price') : t('قابل للتفاوض', 'Negotiable')}</Badge>
                    </div>
                  </div>

                  <h3 className="font-extrabold text-[#06245B] text-base leading-snug">{isAr ? p.nameAr : p.nameEn || p.nameAr}</h3>
                  {p.sku && <p className="text-xs font-mono text-slate-400 mt-0.5">SKU: {p.sku}</p>}

                  <div className="mt-3 p-3 bg-[#EAF4FF]/50 rounded-2xl border border-[#1266D6]/10 flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-500">{fixed ? t('سعر الوحدة', 'Unit price') : t('التسعير', 'Pricing')}</span>
                    {fixed && p.unitPrice != null ? (
                      <span className="font-extrabold text-[#06245B] text-base text-end">
                        {fmt.currency(p.unitPrice, p.currency)}
                        {p.unit && <span className="font-normal text-xs text-slate-400"> / {unitLabel(p.unit)}</span>}
                      </span>
                    ) : (
                      <span className="text-xs font-bold text-amber-700">{t('السعر عند الطلب', 'Price on request')}</span>
                    )}
                  </div>

                  <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                    {[
                      [t('الحد الأدنى', 'MOQ'), `${nf.format(p.minimumOrderQuantity)} ${unitLabel(p.unit)}`],
                      [t('المخزون', 'Stock'), p.availableQuantity != null ? `${nf.format(p.availableQuantity)} ${unitLabel(p.unit)}` : '—'],
                      [t('التسليم', 'Lead time'), p.deliveryLeadTimeDays > 0 ? t(`${p.deliveryLeadTimeDays} يوم`, `${p.deliveryLeadTimeDays} d`) : '—'],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-xl bg-slate-50 border border-slate-100 py-2 px-1">
                        <dd className="text-xs font-bold text-slate-700 truncate">{value}</dd>
                        <dt className="text-[10px] text-slate-400 mt-0.5">{label}</dt>
                      </div>
                    ))}
                  </dl>

                  {(noStock || lowStock) && active && (
                    <p className="mt-3 flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                      <AlertTriangle size={13} className="shrink-0" />
                      {noStock ? t('نفد المخزون', 'Out of stock') : t('المخزون أقل من الحد الأدنى للطلب', 'Stock is below the minimum order')}
                    </p>
                  )}

                  {p.specifications && <p className="text-xs text-slate-500 line-clamp-2 mt-3">{p.specifications}</p>}
                </div>

                <div className="pt-4 mt-4 border-t border-slate-100 flex items-center gap-2">
                  <Button variant="outline" size="xs" icon={<Edit2 size={13} />} onClick={() => openEdit(p)} className="flex-1">
                    {t('تعديل', 'Edit')}
                  </Button>
                  <Button variant="ghost" size="xs" icon={<Copy size={13} />} onClick={() => duplicate(p)} disabled={!isVerified} aria-label={t('نسخ كمنتج جديد', 'Duplicate as new')} title={t('نسخ كمنتج جديد', 'Duplicate as new')} />
                  {active && (
                    <Button variant="ghost" size="xs" icon={<Archive size={13} />} onClick={() => setArchiveTarget(p)} aria-label={t('أرشفة', 'Archive')} title={t('أرشفة', 'Archive')} className="text-red-600 hover:bg-red-50" />
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}

      {truncated && (
        <p className="text-center text-xs text-slate-400">
          {t(`يتم عرض أحدث ${products.length} منتج.`, `Showing your latest ${products.length} products.`)}
        </p>
      )}

      {drawer.open && (
        <ProductDrawer
          key={drawer.key}
          editing={drawer.editing}
          preset={drawer.preset}
          categories={allowedCategories}
          units={unitList}
          isAr={isAr}
          supplierName={supplierName}
          onClose={closeDrawer}
          onSaved={handleSaved}
        />
      )}

      <ConfirmModal
        isOpen={!!archiveTarget}
        onClose={() => setArchiveTarget(null)}
        onConfirm={() => archiveMutation.mutate(archiveTarget.id)}
        loading={archiveMutation.isPending}
        title={t('تأكيد أرشفة المنتج', 'Confirm archive')}
        message={t(
          `هل تريد أرشفة "${archiveTarget?.nameAr}"؟ لن يظهر للمشترين في السوق، ولن تتأثر الصفقات الحالية.`,
          `Archive "${archiveTarget?.nameEn || archiveTarget?.nameAr}"? It will no longer appear to buyers; existing deals are not affected.`
        )}
      />
    </div>
  )
}
