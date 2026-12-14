import { useState, useMemo, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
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
  Search,
  X,
  Eye,
  Wand2,
  AlertTriangle,
  Info,
  ChevronDown,
  AlertCircle,
  RotateCcw,
} from 'lucide-react'
import { catalogService } from '../../shared/api/services/catalogService'
import { photoService, parseProductImages } from '../../shared/api/services/photoService'
import ProductImagesField from '../../components/catalog/ProductImagesField'
import ProductImages from '../../components/catalog/ProductImages'
import ProductCard, { SpecChips, PriceBlock } from '../../components/catalog/ProductCard'
import { specRowsOf, suggestProductName } from '../../components/catalog/productSpecs'
import { ROUTES } from '../../constants/routes'
import { useTranslation } from '../../hooks/useTranslation'
import { useUnitLabel } from '../../hooks/useLabels'
import { useFormat } from '../../hooks/useFormat'
import { usePermissions } from '../../hooks/usePermissions'
import { useRequireVerified } from '../../hooks/useRequireVerified'
import { useAuthStore } from '../../store/authStore'
import { useSectors } from '../../hooks/useSectors'
import SectorChip from '../../components/sector/SectorChip'
import { sectorWordingOf } from '../../shared/sectorWording'
import { useToast } from '../../hooks/useToast'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import { ConfirmModal } from '../../components/ui/Modal'
import EmptyState from '../../components/ui/EmptyState'
import { SpecField } from '../../components/rfq/wizard/WizardFields'
import { specFieldsOf, rootIdOf, UNSURE, OTHER } from '../../components/rfq/wizard/rfqWizard'
import { flattenCategories } from '../../components/rfq/SpecFields'
import {
  FormField,
  TextField,
  TextArea,
  SelectField,
  NumberField,
} from '../../components/ui/FormControls'
import DemoFillButton from '../../components/common/DemoAutofill'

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
  images: [], // public photo paths (CatalogProduct.ImageUrlsJson); optional
  specValues: {}, // values of the sector template (new products); older products keep the text above
  specOther: {}, // template select fields where the supplier typed their own value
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
const SPEC_PREFIX = 'specvalues.'

function parseServerErrors(err) {
  const raw = err?.problem?.errors || err?.response?.data?.errors
  const out = {}
  if (raw && typeof raw === 'object') {
    Object.entries(raw).forEach(([key, val]) => {
      const field = SERVER_FIELD_MAP[key.toLowerCase()]
      const lower = key.toLowerCase()
      const target = field || (lower.startsWith(SPEC_PREFIX) ? `spec_${key.slice(SPEC_PREFIX.length)}` : null)
      if (target) out[target] = Array.isArray(val) ? val[0] : String(val)
    })
  }
  return out
}

/** Template values worth saving: the template's own keys with a real value (the unit field is the product's unit). */
function cleanSpecValues(f, fields) {
  const out = {}
  fields.forEach((fld) => {
    const v = (f.specValues?.[fld.key] ?? '').toString().trim()
    if (v) out[fld.key] = v
  })
  return out
}

function validate(f, t, specFields = [], requireSpecs = true) {
  const e = {}
  if (requireSpecs) {
    specFields.forEach((fld) => {
      if (fld.required && !(f.specValues?.[fld.key] ?? '').toString().trim()) e[`spec_${fld.key}`] = t('supplierProducts.specRequired')
    })
  }
  if (!f.categoryId) e.categoryId = t('supplierProducts.selectAnIndustryCategory')

  const nameAr = f.nameAr.trim()
  if (nameAr.length < 3) e.nameAr = t('supplierProducts.arabicNameIsRequired')
  else if (nameAr.length > 200) e.nameAr = t('supplierProducts.nameIsTooLong')
  if (f.nameEn.trim().length > 200) e.nameEn = t('supplierProducts.nameIsTooLong')
  if (f.sku.trim().length > 50) e.sku = t('supplierProducts.skuIsTooLong')

  if (!f.unit) e.unit = t('supplierProducts.selectAUnit')

  if (f.pricingMode === PRICING.FIXED) {
    const p = Number(f.unitPrice)
    if (f.unitPrice === '' || !(p > 0)) e.unitPrice = t('supplierProducts.enterAUnitPrice')
    else if (p > 1_000_000_000) e.unitPrice = t('supplierProducts.priceIsUnrealisticallyHigh')
  }

  const moq = Number(f.moq)
  if (f.moq === '' || !(moq > 0)) e.moq = t('supplierProducts.enterTheMinimumOrder')

  if (f.stock !== '') {
    const s = Number(f.stock)
    if (!(s >= 0)) e.stock = t('supplierProducts.stockCannotBeNegative')
    else if (f.moq !== '' && moq > s) e.moq = t('supplierProducts.minimumOrderExceedsAvailable')
  }

  const lead = Number(f.leadTime)
  if (f.leadTime === '' || !Number.isInteger(lead) || lead < 1 || lead > 365)
    e.leadTime = t('supplierProducts.leadTimeMustBe')

  if (f.specifications.length > 2000) e.specifications = t('supplierProducts.specificationsExceed2000Characters')
  if (f.descriptionAr.length > 2000) e.descriptionAr = t('supplierProducts.descriptionExceeds2000Characters')
  if (f.descriptionEn.length > 2000) e.descriptionEn = t('supplierProducts.descriptionExceeds2000Characters')
  return e
}

/** The stored paths of a product's images (kept as the API sends them, e.g. /api/v1/company-photos/<id>). */
function parseImagePaths(json) {
  try {
    const list = JSON.parse(json || '[]')
    return Array.isArray(list) ? list.filter((p) => typeof p === 'string') : []
  } catch {
    return []
  }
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
      images: parseImagePaths(editing.imageUrlsJson),
      specValues: { ...(editing.specValues || {}) },
      specOther: {},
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

function ProductPreview({ form, category, supplierName, isAr, templates, categories }) {
  const { t } = useTranslation()
  const fixed = form.pricingMode === PRICING.FIXED
  const placeholder = t('supplierProducts.productNameAppearsHere')
  // The SAME card component the marketplace uses (preview mode: no links, no buttons), fed with the form values.
  const product = {
    categoryId: form.categoryId,
    categoryNameAr: category?.nameAr,
    categoryNameEn: category?.nameEn || category?.nameAr,
    nameAr: form.nameAr.trim() || (isAr ? placeholder : ''),
    nameEn: form.nameEn.trim() || (isAr ? '' : placeholder),
    pricingMode: form.pricingMode,
    unitPrice: fixed && Number(form.unitPrice) > 0 ? Number(form.unitPrice) : null,
    currency: 'EGP',
    unit: form.unit,
    minimumOrderQuantity: Number(form.moq) || 0,
    deliveryLeadTimeDays: Number(form.leadTime) || 0,
    imageUrlsJson: form.images?.length ? JSON.stringify(form.images) : null,
    priceUpdatedAtUtc: fixed && Number(form.unitPrice) > 0 ? new Date().toISOString() : null,
    supplierCompanyName: supplierName,
    specValues: form.specValues || {},
  }
  const specRows = specRowsOf(product, templates, categories, isAr, 4)
  return <ProductCard product={product} isAr={isAr} specRows={specRows} preview />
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

function ProductDrawer({ editing, preset, categories, lockedSector, units, isAr, supplierName, onClose, onSaved }) {
  const { t } = useTranslation()
  const fmt = useFormat()

  const [initial] = useState(() => buildInitial(editing, preset, categories))

  const [form, setForm] = useState(initial)
  const [touched, setTouched] = useState({})
  const [submitted, setSubmitted] = useState(false)
  const [serverErrors, setServerErrors] = useState({})
  const [formError, setFormError] = useState(null)
  const [discardOpen, setDiscardOpen] = useState(false)
  const [descOpen, setDescOpen] = useState(!!(initial.descriptionAr || initial.descriptionEn || initial.sku))
  const [imagesBusy, setImagesBusy] = useState(false)
  const [mobileTab, setMobileTab] = useState('form') // on small screens the preview is a second tab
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

  // The sector template decides the spec fields; a product of a sector with no template keeps the plain text field.
  const { data: allCategories } = useQuery({ queryKey: ['catalog', 'categories'], queryFn: () => catalogService.getCategories(), staleTime: 60_000 })
  const { data: templates } = useQuery({ queryKey: ['catalog', 'sector-templates', 'signed-in'], queryFn: () => catalogService.getSectorTemplates(), staleTime: 5 * 60_000 })
  const sectorId = useMemo(() => rootIdOf(flattenCategories(allCategories || categories), form.categoryId), [allCategories, categories, form.categoryId])
  const specFields = useMemo(() => specFieldsOf((templates || []).find((tpl) => tpl.sectorId === sectorId)), [templates, sectorId])
  // Placeholders come from the sector template (the company's sector is known before a category is chosen).
  const sectorTemplate = (templates || []).find((tpl) => tpl.sectorId === (sectorId || lockedSector?.id))
  const wordingAr = sectorWordingOf(sectorTemplate, 'ar', t)
  const wordingEn = sectorWordingOf(sectorTemplate, 'en', t)
  const wordingUi = isAr ? wordingAr : wordingEn
  // Optional name suggestion from the filled template values; only offered while a name is still empty.
  const suggestedAr = suggestProductName(specFields, form.specValues, true, wordingAr.itemNoun)
  const suggestedEn = suggestProductName(specFields, form.specValues, false, wordingEn.itemNoun)
  const canSuggestName = (!form.nameAr.trim() && !!suggestedAr) || (!form.nameEn.trim() && !!suggestedEn)
  const suggestName = () => setForm((f) => ({
    ...f,
    nameAr: f.nameAr.trim() ? f.nameAr : suggestedAr,
    nameEn: f.nameEn.trim() ? f.nameEn : suggestedEn,
  }))
  // The company chose its sector at onboarding: show it as a read-only chip; pick a category only when the sector has several.
  const sectorLocked = !editing && !!lockedSector
  const hadValues = Object.keys(editing?.specValues || {}).length > 0
  const legacyText = !!editing && !!editing.specifications && !hadValues
  const showTextSpecs = specFields.length === 0 || legacyText
  // A new product needs the required template fields; an older one only once its owner starts filling them in.
  const requireSpecs = !legacyText || Object.keys(cleanSpecValues(form, specFields)).length > 0
  // A stored value that is not one of the options shows as the "Other" answer.
  const specItem = useMemo(() => {
    const otherOn = { ...form.specOther }
    specFields.forEach((fld) => {
      const v = form.specValues?.[fld.key]
      if (fld.type === 'select' && v && v !== UNSURE && otherOn[fld.key] === undefined &&
          !(fld.options || []).some((o) => o.value === v && o.value !== OTHER)) otherOn[fld.key] = true
    })
    return { values: form.specValues || {}, otherOn }
  }, [form.specValues, form.specOther, specFields])
  const setSpec = (key, v) => setForm((f) => ({ ...f, specValues: { ...f.specValues, [key]: v } }))
  const setSpecOther = (key, on) => setForm((f) => ({ ...f, specOther: { ...f.specOther, [key]: on } }))

  const errors = useMemo(() => validate(form, t, specFields, requireSpecs), [form, isAr, specFields, requireSpecs]) // eslint-disable-line react-hooks/exhaustive-deps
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
        ? t('supplierProducts.pleaseReviewTheHighlighted')
        : e?.problem?.detail || e?.response?.data?.detail || t('supplierProducts.couldNotSaveThe')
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
      // photos the product no longer shows are not needed any more
      initial.images.filter((p) => !form.images.includes(p)).forEach((p) => photoService.deleteMine(p.split('/').pop()).catch(() => {}))
      onSaved({ editing: true, addAnother: false, form })
    },
    onError: onSaveError,
  })
  const isSaving = createMutation.isPending || updateMutation.isPending

  const submit = (addAnother = false) => {
    if (isSaving || imagesBusy) return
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
      specifications: showTextSpecs ? form.specifications.trim() || undefined : undefined,
      descriptionAr: form.descriptionAr.trim() || undefined,
      descriptionEn: form.descriptionEn.trim() || undefined,
      // always sent (null = no photos), because an update replaces the whole list
      imageUrlsJson: form.images.length ? JSON.stringify(form.images) : null,
    }
    // Template values: sent when filled; an emptied list clears what was stored; nothing sent keeps an older product's text.
    const spec = cleanSpecValues(form, specFields)
    if (Object.keys(spec).length) payload.specValues = spec
    else if (hadValues) payload.specValues = {}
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
  const title = editing ? t('supplierProducts.editProduct') : t('supplierProducts.newProduct')

  const drawer = (
    <div className="fixed inset-0 z-[1100] flex items-center justify-center sm:p-4 lg:p-6" dir={isAr ? 'rtl' : 'ltr'} role="dialog" aria-modal="true" aria-labelledby="pf-title">
      <div className="absolute inset-0 bg-[#06245B]/55 backdrop-blur-sm" onMouseDown={requestClose} aria-hidden="true" />

      {/* Centered dialog with margins on tablet/desktop; full screen on phones. */}
      <div className="relative h-full sm:h-[calc(100dvh-2rem)] lg:h-[calc(100dvh-3rem)] w-full lg:max-w-5xl bg-[#F4F7FB] flex flex-col shadow-2xl sm:rounded-3xl overflow-hidden animate-fade-in">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 id="pf-title" className="text-lg font-extrabold text-[#06245B]">{title}</h2>
            <p className="text-xs text-slate-500 truncate">
              {editing
                ? t('supplierProducts.changesAppearToBuyers')
                : t('supplierProducts.fillInTheFour')}
            </p>
          </div>
          <button
            type="button"
            onClick={requestClose}
            disabled={isSaving}
            className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors disabled:opacity-50"
            aria-label={t('common.close')}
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
          <DemoFillButton />
          <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-5 gap-6">
            {/* Small screens: the preview is a second tab (on large screens it sits beside the form) */}
            <div role="tablist" aria-label={t('supplierProducts.formTabs')} className="lg:hidden flex gap-1 p-1 bg-slate-200/60 rounded-xl">
              {[['form', t('supplierProducts.tabDetails')], ['preview', t('supplierProducts.tabPreview')]].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={mobileTab === key}
                  onClick={() => setMobileTab(key)}
                  className={`flex-1 py-2 rounded-lg text-sm font-bold ${mobileTab === key ? 'bg-white text-[#06245B] shadow-sm' : 'text-slate-500'}`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Form column */}
            <div className={`lg:col-span-3 space-y-5 ${mobileTab === 'preview' ? 'hidden lg:block' : ''}`}>
              {formError && (
                <div role="alert" className="flex items-start gap-2 p-3 text-xs bg-red-50 text-red-700 border border-red-200 rounded-xl">
                  <AlertCircle size={15} className="mt-0.5 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <Section number="1" title={t('supplierProducts.basicInformation')}>
                {sectorLocked && (
                  <FormField id="pf-sector" label={t('supplierProducts.sectorLocked')}>
                    <SectorChip sector={lockedSector} />
                    {!lockedSector.isOpen && (
                      <p className="text-xs text-[#1266D6] mt-2" data-testid="closed-sector-products-note">{t('supplierProducts.sectorClosedSaved')}</p>
                    )}
                  </FormField>
                )}
                {(!sectorLocked || categories.length > 1) && (
                <FormField
                  id="pf-categoryId"
                  label={t('supplierProducts.industryCategory')}
                  required
                  error={err('categoryId')}
                  helper={editing ? t('supplierProducts.categoryCannotBeChanged') : undefined}
                >
                  <SelectField
                    {...bind('categoryId')}
                    value={form.categoryId}
                    onChange={(e) => setField('categoryId', e.target.value)}
                    disabled={!!editing || isSaving}
                    placeholder={t('supplierProducts.selectCategory')}
                    options={categories.map((c) => ({ value: c.id, label: isAr ? c.nameAr : c.nameEn || c.nameAr }))}
                  />
                </FormField>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField id="pf-nameAr" label={t('supplierProducts.productNameArabic')} required error={err('nameAr')} helper={t('supplierProducts.helpName')}>
                    <TextField
                      {...bind('nameAr')}
                      value={form.nameAr}
                      onChange={(e) => setField('nameAr', e.target.value)}
                      maxLength={200}
                      disabled={isSaving}
                      placeholder={wordingAr.namePlaceholder}
                    />
                  </FormField>
                  <FormField id="pf-nameEn" label={t('supplierProducts.productNameEnglish')} optional error={err('nameEn')}>
                    <TextField
                      {...bind('nameEn')}
                      dir="ltr"
                      value={form.nameEn}
                      onChange={(e) => setField('nameEn', e.target.value)}
                      maxLength={200}
                      disabled={isSaving}
                      placeholder={wordingEn.namePlaceholder}
                    />
                  </FormField>
                </div>

                {canSuggestName && (
                  <button
                    type="button"
                    onClick={suggestName}
                    disabled={isSaving}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1266D6] hover:text-[#06245B]"
                    data-testid="suggest-name"
                  >
                    <Wand2 size={14} />
                    {t('supplierProducts.suggestName')}
                  </button>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField id="pf-unit" label={t('supplierProducts.unitOfMeasure')} required error={err('unit')} helper={t('supplierProducts.helpUnit')}>
                    <SelectField
                      {...bind('unit')}
                      value={form.unit}
                      onChange={(e) => setField('unit', e.target.value)}
                      disabled={isSaving}
                      placeholder={t('supplierProducts.selectUnit')}
                      options={unitOptions}
                    />
                  </FormField>
                </div>

                {specFields.length > 0 && (
                  <div className="space-y-4 pt-1" data-testid="product-spec-fields">
                    <div>
                      <p className="text-xs font-bold text-[#06245B]">{t('supplierProducts.specsTitle')}</p>
                      <p className="text-xs text-slate-400 mt-0.5">{t('supplierProducts.specsHint')}</p>
                    </div>
                    {specFields.map((fld) => (
                      <SpecField
                        key={fld.key}
                        field={fld}
                        item={specItem}
                        isAr={isAr}
                        allowUnsure={false}
                        error={err(`spec_${fld.key}`)}
                        errorId={`pf-spec_${fld.key}-error`}
                        onValue={(v) => setSpec(fld.key, v)}
                        onOther={(on) => setSpecOther(fld.key, on)}
                      />
                    ))}
                  </div>
                )}
              </Section>

              <Section number="2" title={t('supplierProducts.pricing')} subtitle={t('supplierProducts.chooseHowBuyersPurchase')}>
                <div role="radiogroup" aria-label={t('supplierProducts.pricingMode2')} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    [PRICING.FIXED, t('supplierProducts.fixedPrice'), t('supplierProducts.pricingFixedHint'), 'border-[#1266D6] bg-blue-50 text-[#06245B] ring-1 ring-[#1266D6]/30'],
                    [PRICING.NEGOTIABLE, t('supplierProducts.negotiable'), t('supplierProducts.pricingNegotiableHint'), 'border-amber-500 bg-amber-50 text-amber-900 ring-1 ring-amber-300'],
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
                    label={t('quote.compare.unitPrice')}
                    required
                    error={err('unitPrice')}
                    helper={t('supplierProducts.helpPrice')}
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

              <Section number="3" title={t('supplierProducts.quantitiesDelivery')}>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <FormField id="pf-moq" label={t('supplierProducts.minimumOrder')} required error={err('moq')} helper={t('supplierProducts.helpMoq')}>
                    <NumberField {...bind('moq')} value={form.moq} onChange={(v) => setField('moq', v)} min={0.01} step={1} decimals={2} suffix={unitLabel || undefined} disabled={isSaving} />
                  </FormField>
                  <FormField id="pf-stock" label={t('supplierProducts.availableStock')} optional error={err('stock')} helper={t('supplierProducts.helpStock')}>
                    <NumberField {...bind('stock')} value={form.stock} onChange={(v) => setField('stock', v)} min={0} step={1} decimals={2} suffix={unitLabel || undefined} disabled={isSaving} />
                  </FormField>
                  <FormField id="pf-leadTime" label={t('supplierProducts.leadTime2')} required error={err('leadTime')} helper={t('supplierProducts.helpLeadTime')}>
                    <NumberField {...bind('leadTime')} value={form.leadTime} onChange={(v) => setField('leadTime', v)} min={1} max={365} step={1} decimals={0} suffix={t('myOffers.days')} disabled={isSaving} />
                  </FormField>
                </div>
                {showMoqValue && (
                  <p className="flex items-center gap-1.5 text-xs text-slate-500 bg-slate-50 border border-slate-100 rounded-xl px-3 py-2">
                    <Info size={13} className="text-[#1266D6] shrink-0" />
                    {t('supplierProducts.smallestPossibleOrderMoqvalue', { moqValue: fmt.currency(moqValue) })}
                  </p>
                )}
              </Section>

              <Section number="4" title={t('myOffers.details')} subtitle={t('supplierProducts.anythingThatHelpsThe')}>
                {showTextSpecs && (
                  <FormField id="pf-specifications" label={t('supplierProducts.technicalSpecifications')} optional error={err('specifications')}>
                    <TextArea
                      {...bind('specifications')}
                      rows={4}
                      value={form.specifications}
                      onChange={(e) => setField('specifications', e.target.value)}
                      maxLength={2000}
                      disabled={isSaving}
                      placeholder={wordingUi.specsPlaceholder}
                    />
                    <Counter value={form.specifications} max={2000} />
                  </FormField>
                )}

                <ProductImagesField
                  value={form.images}
                  onChange={(images) => setField('images', images)}
                  onBusyChange={setImagesBusy}
                  disabled={isSaving}
                />

                <button
                  type="button"
                  onClick={() => setDescOpen((o) => !o)}
                  aria-expanded={descOpen}
                  className="flex items-center gap-1.5 text-xs font-bold text-[#1266D6] hover:text-[#06245B]"
                >
                  <ChevronDown size={14} className={`transition-transform ${descOpen ? 'rotate-180' : ''}`} />
                  {descOpen ? t('supplierProducts.extras.hide') : t('supplierProducts.extras.show')}
                </button>

                {descOpen && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4" data-testid="product-extras">
                    <FormField
                      id="pf-sku"
                      label={t('supplierProducts.skuLabel')}
                      optional
                      error={err('sku')}
                      helper={editing ? t('supplierProducts.cannotBeChangedAfter') : t('supplierProducts.helpSku')}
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
                    <div className="hidden sm:block" aria-hidden="true" />
                    <FormField id="pf-descriptionAr" label={t('supplierProducts.descriptionArabic')} optional error={err('descriptionAr')} helper={t('supplierProducts.helpDescription')}>
                      <TextArea {...bind('descriptionAr')} rows={4} value={form.descriptionAr} onChange={(e) => setField('descriptionAr', e.target.value)} maxLength={2000} disabled={isSaving} />
                      <Counter value={form.descriptionAr} max={2000} />
                    </FormField>
                    <FormField id="pf-descriptionEn" label={t('supplierProducts.descriptionEnglish')} optional error={err('descriptionEn')} helper={t('supplierProducts.helpDescriptionEn')}>
                      <TextArea {...bind('descriptionEn')} dir="ltr" rows={4} value={form.descriptionEn} onChange={(e) => setField('descriptionEn', e.target.value)} maxLength={2000} disabled={isSaving} />
                      <Counter value={form.descriptionEn} max={2000} />
                    </FormField>
                  </div>
                )}
              </Section>
            </div>

            {/* Live preview */}
            <aside className={`${mobileTab === 'preview' ? 'block' : 'hidden'} lg:block lg:col-span-2`} data-testid="product-preview">
              <div className="sticky top-0 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
                  <Eye size={14} />
                  {t('supplierProducts.previewHowBuyersWill')}
                </div>
                <ProductPreview form={form} category={category} supplierName={supplierName} isAr={isAr} templates={templates} categories={allCategories || categories} />
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {t('supplierProducts.thePreviewApproximatesThe')}
                </p>
              </div>
            </aside>
          </div>
        </form>

        {/* Sticky footer */}
        <div className="px-5 sm:px-6 py-3.5 bg-white border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 shrink-0">
          <span className="text-xs text-slate-400 hidden sm:block">
            {dirty ? t('supplierProducts.youHaveUnsavedChanges') : ''}
          </span>
          <div className="flex flex-col-reverse sm:flex-row gap-2">
            <Button type="button" variant="ghost" size="md" onClick={requestClose} disabled={isSaving}>
              {t('common.cancel')}
            </Button>
            {!editing && (
              <Button type="button" variant="outline" size="md" onClick={() => submit(true)} disabled={isSaving}>
                {t('supplierProducts.publishAddAnother')}
              </Button>
            )}
            <Button type="button" variant="primary" size="md" loading={isSaving} onClick={() => submit(false)}>
              {editing ? t('supplierProducts.saveChanges') : t('supplierProducts.publishProduct')}
            </Button>
          </div>
        </div>

        {/* Discard confirm */}
        {discardOpen && (
          <div className="absolute inset-0 z-10 flex items-center justify-center p-4 bg-[#06245B]/50" onMouseDown={() => setDiscardOpen(false)}>
            <div role="alertdialog" aria-modal="true" aria-labelledby="pf-discard" className="w-full max-w-sm bg-white rounded-2xl p-5 shadow-2xl space-y-4" onMouseDown={(e) => e.stopPropagation()}>
              <h3 id="pf-discard" className="font-extrabold text-[#06245B] flex items-center gap-2">
                <AlertTriangle size={18} className="text-amber-500" />
                {t('supplierProducts.discardChanges')}
              </h3>
              <p className="text-sm text-slate-500">{t('supplierProducts.youHaveNotSaved')}</p>
              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" onClick={() => setDiscardOpen(false)}>{t('supplierProducts.keepEditing')}</Button>
                <Button variant="danger" size="sm" onClick={onClose}>{t('supplierProducts.discard')}</Button>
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
  const { language, t } = useTranslation()
  const isAr = language === 'ar'
  const toast = useToast()
  const queryClient = useQueryClient()
  const { isSupplier, isVerified } = usePermissions()
  const { requireVerified } = useRequireVerified()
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
  const { data: sectorTemplates } = useQuery({
    queryKey: ['catalog', 'sector-templates'],
    queryFn: () => catalogService.getSectorTemplates(),
    staleTime: 5 * 60_000,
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

  // Products of a sector that is not open yet are kept but hidden from the marketplace (the backend enforces it).
  const closedCategoryIds = useMemo(() => {
    const ids = new Set()
    const walk = (c) => { ids.add(c.id); (c.subCategories || []).forEach(walk) }
    ;(categories || []).filter((c) => !c.parentCategoryId && c.isOpen === false).forEach(walk)
    return ids
  }, [categories])

  const allowedCategories = useMemo(() => (categories || []).filter((c) => c.isMarketplaceAllowed ?? true), [categories])
  // A company with a sector lists products only in that sector (the backend enforces it); older companies without one keep the full list.
  const { sectors } = useSectors()
  const lockedSector = user?.company?.sectorId ? sectors.find((s) => s.id === user.company.sectorId) || null : null
  const drawerCategories = useMemo(
    () => (lockedSector ? flattenCategories(allowedCategories.filter((c) => c.id === lockedSector.id)) : allowedCategories),
    [lockedSector, allowedCategories]
  )
  const unitList = units || []
  const products = useMemo(() => productsData?.items || [], [productsData])

  const counts = useMemo(() => {
    const active = products.filter(isActive).length
    // "Hidden" = live products buyers cannot see yet: the whole supplier is unverified, or the product's sector is closed.
    const hidden = products.filter((p) => isActive(p) && (!isVerified || closedCategoryIds.has(p.categoryId))).length
    return { all: products.length, active, archived: products.length - active, hidden }
  }, [products, isVerified, closedCategoryIds])
  const companySectorClosed = !!(user?.company?.sectorId && closedCategoryIds.has(user.company.sectorId))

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
      toast.info(t('supplierProducts.productArchivedAndUnlisted'))
      setArchiveTarget(null)
      queryClient.invalidateQueries({ queryKey: ['catalog'] })
    },
    onError: (e) => toast.error(e?.problem?.detail || t('supplierProducts.couldNotArchiveThe')),
  })

  // Restore = a normal update with isActive: true (the backend also clears the archived flag). The full product is re-sent because an update replaces it.
  const restoreMutation = useMutation({
    mutationFn: (p) => catalogService.updateProduct(p.id, {
      categoryId: p.categoryId,
      nameAr: p.nameAr,
      nameEn: p.nameEn || undefined,
      pricingMode: p.pricingMode,
      unitPrice: isFixedMode(p) ? p.unitPrice : null,
      unit: p.unit,
      minimumOrderQuantity: p.minimumOrderQuantity,
      availableQuantity: p.availableQuantity ?? undefined,
      deliveryLeadTimeDays: p.deliveryLeadTimeDays,
      specifications: p.specifications || undefined,
      descriptionAr: p.descriptionAr || undefined,
      descriptionEn: p.descriptionEn || undefined,
      imageUrlsJson: p.imageUrlsJson ?? null,
      isActive: true,
    }),
    onSuccess: () => {
      toast.success(t('supplierProducts.productRestored'))
      queryClient.invalidateQueries({ queryKey: ['catalog'] })
    },
    onError: (e) => toast.error(e?.problem?.detail || t('supplierProducts.couldNotRestore')),
  })

  // Unverified suppliers see the button; clicking it opens the verification prompt (also covers duplicate).
  const openCreate = (preset = null) => requireVerified() && setDrawer((d) => ({ open: true, key: d.key + 1, editing: null, preset }))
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
      specValues: { ...(p.specValues || {}) },
    })
  const closeDrawer = () => setDrawer((d) => ({ ...d, open: false }))

  // Link from the marketplace ("New product"): /catalog/my-products?new=1 opens the create form once.
  const [searchParams, setSearchParams] = useSearchParams()
  useEffect(() => {
    if (searchParams.get('new') !== '1') return
    setSearchParams((prev) => { const n = new URLSearchParams(prev); n.delete('new'); return n }, { replace: true })
    openCreate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  const handleSaved = ({ editing, addAnother, form }) => {
    toast.success(editing ? t('supplierProducts.productUpdated') : t('supplierProducts.productPublishedToThe'))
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
    ['active', t('supplierProducts.active'), counts.active],
    ['archived', t('supplierProducts.archived2'), counts.archived],
    ['all', t('common.all'), counts.all],
  ]

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-[#1266D6] text-xs font-bold mb-2">
              <Layers size={14} />
              <span>{t('supplierProducts.supplierProducts')}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#06245B] tracking-tight">{t('supplierProducts.myMarketplaceProducts')}</h1>
            <p className="text-sm text-slate-500 mt-1 max-w-2xl">
              {t('supplierProducts.whatYouPublishHere')}
            </p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <Button as={Link} to="/marketplace" variant="outline" size="md" icon={<BackIcon size={16} />}>
              {t('supplierProducts.viewMarketplace')}
            </Button>
            <Button variant="primary" size="md" icon={<Plus size={18} />} onClick={() => openCreate()}>
              {t('supplierProducts.newProduct')}
            </Button>
          </div>
        </div>
      </div>

      {!isVerified && (
        <div role="alert" data-testid="unverified-banner" className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <AlertTriangle size={18} className="text-amber-700 shrink-0" />
          <div className="flex-1 text-sm text-amber-900">
            <p className="font-bold">{t('supplierProducts.unverifiedTitle')}</p>
            <p className="text-xs mt-0.5">{t('supplierProducts.unverifiedBody')}</p>
          </div>
          <Button as={Link} to={ROUTES.VERIFICATION} variant="outline" size="sm">{t('supplierProducts.goToVerification')}</Button>
        </div>
      )}
      {isVerified && companySectorClosed && (
        <div role="note" data-testid="sector-closed-note" className="flex items-start gap-3 rounded-2xl border border-blue-100 bg-blue-50 p-4 text-sm text-[#06245B]">
          <AlertTriangle size={18} className="text-[#1266D6] shrink-0 mt-0.5" />
          <p>{t('supplierProducts.sectorClosedNote')}</p>
        </div>
      )}

      {products.length > 0 && (
        <dl data-testid="products-summary" className="grid grid-cols-3 gap-3">
          {[
            ['active', t('supplierProducts.active'), counts.active],
            ['archived', t('supplierProducts.archived2'), counts.archived],
            ['hidden', t('supplierProducts.summaryHidden'), counts.hidden],
          ].map(([key, label, value]) => (
            <div key={key} className="bg-white rounded-2xl border border-slate-200/80 px-4 py-3">
              <dd className="text-xl font-extrabold text-[#06245B]">{nf.format(value)}</dd>
              <dt className="text-xs text-slate-500">{label}</dt>
            </div>
          ))}
        </dl>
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
                placeholder={t('supplierProducts.searchByNameOr')}
                aria-label={t('supplierProducts.searchMyProducts')}
                className="w-full h-10 ps-9 pe-9 rounded-xl border border-slate-300 text-sm bg-white outline-none focus:border-[#1266D6] focus:ring-2 focus:ring-[#1266D6]/15"
              />
              {q && (
                <button type="button" onClick={() => setQ('')} aria-label={t('supplierProducts.clearSearch')} className="absolute end-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-slate-400 hover:text-slate-600">
                  <X size={14} />
                </button>
              )}
            </div>

            <div role="tablist" aria-label={t('supplierProducts.productStatus')} className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-bold shrink-0">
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
              <select value={pricing} onChange={(e) => setPricing(e.target.value)} aria-label={t('supplierProducts.pricingMode')} className="h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold bg-white outline-none focus:border-[#1266D6]">
                <option value="all">{t('supplierProducts.allPricing')}</option>
                <option value="fixed">{t('supplierProducts.fixedPrice')}</option>
                <option value="negotiable">{t('supplierProducts.negotiable')}</option>
              </select>
              <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label={t('supplierProducts.sort')} className="h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold bg-white outline-none focus:border-[#1266D6]">
                <option value="newest">{t('supplierProducts.newest')}</option>
                <option value="name">{t('supplierProducts.name')}</option>
                <option value="priceAsc">{t('supplierProducts.priceLowToHigh')}</option>
                <option value="priceDesc">{t('supplierProducts.priceHighToLow')}</option>
              </select>
            </div>
          </div>
          <p className="text-xs text-slate-400" aria-live="polite">
            {t('supplierProducts.countProducts', { count: nf.format(visible.length) })}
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
          <p className="text-sm text-slate-600">{t('supplierProducts.couldNotLoadYour')}</p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>{t('myOffers.retry')}</Button>
        </div>
      ) : products.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 border border-slate-200/80 text-center">
          <EmptyState
            icon={Package}
            title={t('supplierProducts.noProductsListedYet')}
            description={t('supplierProducts.publishYourFirstProduct2')}
            action={<Button variant="primary" size="sm" icon={<Plus size={16} />} onClick={() => openCreate()}>{t('supplierProducts.publishYourFirstProduct')}</Button>}
          />
        </div>
      ) : visible.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 border border-slate-200/80 text-center">
          <EmptyState
            icon={Search}
            title={t('supplierProducts.noResults')}
            description={t('supplierProducts.tryAdjustingYourSearch')}
            action={hasFilters ? <Button variant="outline" size="sm" onClick={resetFilters}>{t('supplierProducts.showAllProducts')}</Button> : null}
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
                  <ProductImages images={parseProductImages(p.imageUrlsJson)} className="mb-3" />
                  <div className="flex items-center justify-between gap-2 mb-3">
                    {category ? (
                      <span className="text-xs font-bold text-[#1266D6] bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-100 truncate">{category}</span>
                    ) : <span />}
                    <div className="flex items-center gap-1.5 shrink-0">
                      {!active && <Badge variant="navy">{t('supplierProducts.archived')}</Badge>}
                      {closedCategoryIds.has(p.categoryId) && <Badge variant="info" data-testid={`product-hidden-${p.id}`}>{t('supplierProducts.hiddenUntilOpen')}</Badge>}
                      <Badge variant={fixed ? 'success' : 'warning'}>{fixed ? t('supplierProducts.fixedPrice') : t('supplierProducts.negotiable')}</Badge>
                    </div>
                  </div>

                  <h3 className="font-extrabold text-[#06245B] text-base leading-snug">{isAr ? p.nameAr : p.nameEn || p.nameAr}</h3>
                  {p.sku && <p className="text-xs font-mono text-slate-400 mt-0.5">{t('common.sku')}: {p.sku}</p>}

                  <div className="mt-3"><SpecChips rows={specRowsOf(p, sectorTemplates, categories, isAr, 4)} /></div>
                  <div className="mt-3"><PriceBlock product={p} isAr={isAr} /></div>

                  <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                    {[
                      [t('supplierProducts.moq'), `${nf.format(p.minimumOrderQuantity)} ${unitLabel(p.unit)}`],
                      [t('supplierProducts.stock'), p.availableQuantity != null ? `${nf.format(p.availableQuantity)} ${unitLabel(p.unit)}` : '—'],
                      [t('supplierProducts.leadTime'), p.deliveryLeadTimeDays > 0 ? t('supplierProducts.deliveryleadtimedaysD', { deliveryLeadTimeDays: p.deliveryLeadTimeDays }) : '—'],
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
                      {noStock ? t('supplierProducts.outOfStock') : t('supplierProducts.stockIsBelowThe')}
                    </p>
                  )}

                  {p.specifications && <p className="text-xs text-slate-500 line-clamp-2 mt-3">{p.specifications}</p>}
                </div>

                <div className="pt-4 mt-4 border-t border-slate-100 flex items-center gap-2">
                  <Button variant="outline" size="xs" icon={<Edit2 size={13} />} onClick={() => openEdit(p)} className="flex-1">
                    {t('common.edit')}
                  </Button>
                  <Button variant="ghost" size="xs" icon={<Copy size={13} />} onClick={() => duplicate(p)} aria-label={t('supplierProducts.duplicateAsNew')} title={t('supplierProducts.duplicateAsNew')} />
                  {active && !closedCategoryIds.has(p.categoryId) && isVerified && (
                    <Button as={Link} to={ROUTES.PRODUCT_DETAIL(p.id)} variant="ghost" size="xs" icon={<Eye size={13} />} aria-label={t('supplierProducts.viewInMarketplace')} title={t('supplierProducts.viewInMarketplace')} />
                  )}
                  {!active && (
                    <Button variant="outline" size="xs" icon={<RotateCcw size={13} />} loading={restoreMutation.isPending && restoreMutation.variables?.id === p.id} onClick={() => restoreMutation.mutate(p)}>
                      {t('supplierProducts.restore')}
                    </Button>
                  )}
                  {active && (
                    <Button variant="ghost" size="xs" icon={<Archive size={13} />} onClick={() => setArchiveTarget(p)} aria-label={t('supplierProducts.archive')} title={t('supplierProducts.archive')} className="text-red-600 hover:bg-red-50" />
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}

      {truncated && (
        <p className="text-center text-xs text-slate-400">
          {t('supplierProducts.showingYourLatestCount', { count: products.length })}
        </p>
      )}

      {drawer.open && (
        <ProductDrawer
          key={drawer.key}
          editing={drawer.editing}
          preset={drawer.preset}
          categories={drawer.editing ? allowedCategories : drawerCategories}
          lockedSector={lockedSector}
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
        title={t('supplierProducts.confirmArchive')}
        message={t('supplierProducts.confirmArchiveMessage', { name: isAr ? archiveTarget?.nameAr : (archiveTarget?.nameEn || archiveTarget?.nameAr) })}
      />
    </div>
  )
}
