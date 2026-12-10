import { useCallback, useEffect, useMemo } from 'react'
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom'
import { useForm, useFieldArray, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowLeft, Plus, Trash2, AlertCircle, Package, CheckCircle2, Building2 } from 'lucide-react'
import { rfqService } from '../shared/api/services/rfqService'
import { catalogService } from '../shared/api/services/catalogService'
import { useGovernorates } from '../hooks/useGovernorates'
import { useTranslation } from '../hooks/useTranslation'
import ClosedSectorNotice from '../components/rfq/ClosedSectorNotice'
import SpecFields, { templateForCategory } from '../components/rfq/SpecFields'
import { usePermissions } from '../hooks/usePermissions'
import { useToast } from '../hooks/useToast'
import Button from '../components/ui/Button'
import Input from '../components/ui/Input'
import Card, { CardHeader } from '../components/ui/Card'
import { PageSpinner } from '../components/ui/Spinner'

/* ----------------------------- constants ----------------------------- */

const selectClass =
  'w-full px-3 py-2.5 rounded-lg border border-[rgba(6,36,91,0.12)] text-sm focus:outline-none focus:border-[#1266D6] focus:ring-2 focus:ring-[#1266D6]/10 text-[#1E293B] bg-white'
const textareaClass =
  'w-full px-3 py-2.5 rounded-lg border border-[rgba(6,36,91,0.12)] text-sm focus:outline-none focus:border-[#1266D6] focus:ring-2 focus:ring-[#1266D6]/10 resize-none text-[#1E293B] placeholder:text-[#94A3B8]'
const labelClass = 'block text-sm font-medium text-[#475569] mb-1'

const toDateInput = (d) => d.toISOString().split('T')[0]
const addDays = (n) => {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return d
}

/* ------------------------------- schema ------------------------------ */

// Empty inputs ('' or NaN) become undefined so optional numeric fields don't fail validation.
const emptyToUndefined = (v) =>
  v === '' || v == null || (typeof v === 'number' && Number.isNaN(v)) ? undefined : v

const optionalPositive = (msg) =>
  z.preprocess(emptyToUndefined, z.coerce.number({ invalid_type_error: msg }).positive(msg).optional())

const buildSchema = (t) => {

  const item = z.object({
    categoryId: z.string().min(1, t('createRfq.selectACategory')),
    materialId: z.string().optional(),
    materialName: z.string().min(2, t('createRfq.materialNameIsRequired')),
    specifications: z.string().min(5, t('createRfq.addSpecificationsMin5')),
    quantity: z.coerce
      .number({ invalid_type_error: t('createRfq.enterANumericQuantity') })
      .positive(t('createRfq.quantityMustBeGreater')),
    unitOfMeasureId: z.string().optional(),
    specValues: z.record(z.string(), z.string().nullish()).optional(),
    targetPricePerUnit: optionalPositive(t('createRfq.priceMustBeGreater')),
  })

  return z
    .object({
      title: z.string().min(5, t('createRfq.titleMustBeAt')),
      deliveryGovernorate: z.string().min(1, t('createRfq.selectAGovernorate')),
      deliveryCity: z.string().optional(),
      deliveryAddress: z.string().min(5, t('createRfq.enterTheDeliveryAddress')),
      closingDateUtc: z.string().min(1, t('createRfq.selectAClosingDate')),
      requiredDeliveryDateUtc: z.string().optional(),
      targetBudget: optionalPositive(t('createRfq.budgetMustBeGreater')),
      notes: z.string().optional(),
      items: z.array(item).min(1, t('createRfq.addAtLeastOne')),
    })
    .refine((d) => !d.requiredDeliveryDateUtc || !d.closingDateUtc || d.requiredDeliveryDateUtc >= d.closingDateUtc, {
      path: ['requiredDeliveryDateUtc'],
      message: t('createRfq.deliveryDateMustBe'),
    })
}

/* ----------------------------- prefill ------------------------------- */

// Everything prefilled goes into defaultValues once, so later re-renders never overwrite user edits.
const buildDefaults = (prefilled, t) => {
  const matDisplay = prefilled?.materialName || prefilled?.materialCode || ''
  const supplier = prefilled?.targetSupplierName

  let title = ''
  if (matDisplay) {
    title = supplier
      ? t('createRfq.rfqToSupplierMatdisplay', { supplier, matDisplay })
      : t('createRfq.rfqSupplyOfMatdisplay', { matDisplay })
  }

  const specifications =
    prefilled?.specifications ||
    (matDisplay
      ? t('createRfq.supplyOfMatdisplayConforming', { matDisplay })
      : '')

  return {
    title,
    notes: supplier ? t('createRfq.targetedRfqForSupplier', { supplier }) : '',
    deliveryGovernorate: prefilled?.governorate || '',
    deliveryCity: prefilled?.city || '',
    deliveryAddress: prefilled?.deliveryAddress || '',
    closingDateUtc: toDateInput(addDays(7)),
    requiredDeliveryDateUtc: '',
    targetBudget: '',
    items: [
      {
        categoryId: prefilled?.categoryId || '',
        materialId: prefilled?.materialId || '',
        materialName: matDisplay,
        specifications,
        quantity: prefilled?.quantity ?? '',
        unitOfMeasureId: '',
        targetPricePerUnit: '',
      },
    ],
  }
}

/* ----------------------------- line item ----------------------------- */

// Only the keys of the item's current sector template, without empty values.
function cleanSpecValues(item, templates, flatCategories) {
  const fields = templateForCategory(templates, flatCategories, item.categoryId)?.fields
  if (!fields?.length) return undefined
  const out = {}
  fields.forEach((f) => {
    const v = item.specValues?.[f.key]
    if (v !== undefined && v !== null && String(v).trim() !== '') out[f.key] = String(v).trim()
  })
  return Object.keys(out).length ? out : undefined
}

function LineItemRow({ index, canRemove, onRemove, categories, templates, units, isAr, register, errors, setValue, watch }) {
  const { t } = useTranslation()
  const itemErrors = errors.items?.[index]
  const categoryId = watch(`items.${index}.categoryId`)

  const { data: materials } = useQuery({
    queryKey: ['catalog', 'materials', categoryId],
    queryFn: () => catalogService.getMaterials({ categoryId, pageSize: 200 }),
    enabled: !!categoryId,
  })

  const nameOf = (o) => (isAr ? o.nameAr || o.nameEn : o.nameEn || o.nameAr)
  const materialItems = materials?.items || []

  const categoryReg = register(`items.${index}.categoryId`)
  const materialReg = register(`items.${index}.materialName`)

  return (
    <div className="p-4 bg-[#F4F7FB] rounded-xl border border-[rgba(6,36,91,0.08)] space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-[#06245B]">{t('createRfq.itemIndex', { index: index + 1 })}</span>
        {canRemove && (
          <button
            type="button"
            onClick={onRemove}
            className="p-1.5 rounded-lg hover:bg-red-50 text-[#EF4444] transition-colors"
            title={t('createRfq.remove')}
            aria-label={t('createRfq.removeItem')}
          >
            <Trash2 size={16} />
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Category */}
        <div>
          <label className={labelClass}>{t('catalog.category')} *</label>
          <select
            {...categoryReg}
            onChange={(e) => {
              categoryReg.onChange(e)
              // a new category invalidates the previously picked material
              setValue(`items.${index}.materialId`, '')
              setValue(`items.${index}.materialName`, '')
              // spec values belong to the previous sector's template
              setValue(`items.${index}.specValues`, {})
            }}
            className={selectClass}
          >
            <option value="">{t('createRfq.selectCategory')}</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {'—'.repeat(cat._depth)}
                {cat._depth > 0 ? ' ' : ''}
                {nameOf(cat)}
              </option>
            ))}
          </select>
          {itemErrors?.categoryId && <p className="text-[#EF4444] text-xs mt-1">{itemErrors.categoryId.message}</p>}
        </div>

        {/* Material: ONE field. Type freely, or pick a catalog suggestion. */}
        <div>
          <Input
            label={`${t('catalog.material')} *`}
            placeholder={materialItems.length ? t('createRfq.typeOrPickFrom') : t('createRfq.materialName')}
            list={`materials-${index}`}
            autoComplete="off"
            {...materialReg}
            onChange={(e) => {
              materialReg.onChange(e)
              const match = materialItems.find((m) => nameOf(m) === e.target.value)
              setValue(`items.${index}.materialId`, match?.id || '')
            }}
            error={itemErrors?.materialName?.message}
          />
          <datalist id={`materials-${index}`}>
            {materialItems.map((m) => (
              <option key={m.id} value={nameOf(m)} />
            ))}
          </datalist>
        </div>

        {/* Quantity + unit + target price */}
        <Input
          type="number"
          inputMode="decimal"
          step="any"
          min="0"
          label={`${t('rfq.quantity')} *`}
          {...register(`items.${index}.quantity`)}
          error={itemErrors?.quantity?.message}
        />

        <div>
          <label className={labelClass}>{t('createRfq.unit')}</label>
          <select {...register(`items.${index}.unitOfMeasureId`)} className={selectClass}>
            <option value="">{t('createRfq.selectUnit')}</option>
            {units.map((unit) => (
              <option key={unit.id} value={unit.id}>
                {isAr
                  ? `${unit.nameAr} (${unit.symbolAr || unit.code})`
                  : `${unit.nameEn} (${unit.symbolEn || unit.code})`}
              </option>
            ))}
          </select>
        </div>

        <Input
          type="number"
          inputMode="decimal"
          step="any"
          min="0"
          label={t('createRfq.targetUnitPriceOptional')}
          {...register(`items.${index}.targetPricePerUnit`)}
          error={itemErrors?.targetPricePerUnit?.message}
        />
      </div>

      {/* Sector spec template (open sectors only; a closed sector shows none) */}
      <SpecFields fields={templateForCategory(templates, categories, categoryId)?.fields} index={index} register={register} />

      {/* Specifications */}
      <div>
        <label className={labelClass}>{t('rfq.specifications')} *</label>
        <textarea
          {...register(`items.${index}.specifications`)}
          rows={3}
          placeholder={t('createRfq.gradeSizeRequiredStandards')}
          className={textareaClass}
        />
        {itemErrors?.specifications && <p className="text-[#EF4444] text-xs mt-1">{itemErrors.specifications.message}</p>}
      </div>
    </div>
  )
}

/* -------------------------------- page ------------------------------- */

export default function CreateRfqPage() {
  const { language, t } = useTranslation()
  const isAr = language === 'ar'
  const { options: governorateOptions } = useGovernorates(isAr)
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const toast = useToast()
  const { canManageRfqs, isSupplierOnly } = usePermissions()

  // Prefilled material/supplier from navigation state or URL query
  const prefilled = useMemo(() => {
    const fromState = location.state?.prefilledMaterial
    if (fromState) return fromState

    const get = (k) => searchParams.get(k) || undefined
    const materialId = get('materialId')
    const materialCode = get('materialCode')
    const materialName = get('materialName')
    const targetSupplierId = get('supplierId') || get('targetSupplierId')
    const targetSupplierName = get('supplierName') || get('targetSupplierName')

    const catId = get('catId')
    if (!(materialId || materialCode || materialName || targetSupplierId || targetSupplierName || catId)) return null
    const qty = get('qty')
    return {
      materialId,
      materialCode,
      materialName,
      categoryId: catId,
      unit: get('unit'),
      quantity: qty ? Number(qty) : undefined,
      targetSupplierId,
      targetSupplierName,
    }
  }, [location.state, searchParams])

  const isPrefilled = Boolean(prefilled?.materialName || prefilled?.materialCode || prefilled?.targetSupplierName)

  const schema = useMemo(() => buildSchema(t), [isAr])

  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
    setValue,
    watch,
  } = useForm({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    defaultValues: buildDefaults(prefilled, t),
  })

  const { fields, append, remove } = useFieldArray({ control, name: 'items' })

  const { data: categories, isLoading: loadingCategories } = useQuery({
    queryKey: ['catalog', 'categories'],
    queryFn: () => catalogService.getCategories(),
  })
  const { data: templates } = useQuery({
    queryKey: ['catalog', 'sector-templates'],
    queryFn: () => catalogService.getSectorTemplates(),
  })
  const { data: units, isLoading: loadingUnits } = useQuery({
    queryKey: ['catalog', 'units'],
    queryFn: () => catalogService.getUnits(),
  })

  // The only thing that depends on async data: match the prefilled unit once units are loaded
  useEffect(() => {
    if (!units?.length || !prefilled?.unit) return
    const target = prefilled.unit.toLowerCase()
    const found = units.find(
      (u) =>
        u.id === prefilled.unitOfMeasureId ||
        u.code?.toLowerCase() === target ||
        u.nameEn?.toLowerCase() === target ||
        u.nameAr?.includes(prefilled.unit)
    )
    if (found) setValue('items.0.unitOfMeasureId', found.id)
  }, [units, prefilled, setValue])

  // Flatten the category tree (keeps depth for indentation)
  const flatCategories = useMemo(() => {
    const flat = []
    const walk = (cats, depth = 0) =>
      cats.forEach((cat) => {
        flat.push({ ...cat, _depth: depth })
        if (cat.subCategories?.length) walk(cat.subCategories, depth + 1)
      })
    if (categories) walk(categories)
    return flat
  }, [categories])

  // Sector gate: tell the buyer early when every chosen category is in a sector that is not open yet.
  const watchedItems = useWatch({ control, name: 'items' })
  const sectorClosed = useMemo(() => {
    const chosen = (watchedItems || []).map((i) => i?.categoryId).filter(Boolean)
    if (!chosen.length) return false
    return chosen.every((id) => flatCategories.find((c) => c.id === id)?.isOpen === false)
  }, [watchedItems, flatCategories])

  const createMutation = useMutation({
    mutationFn: (data) => rfqService.create(data),
    onSuccess: (rfq) => {
      toast.success(t('createRfq.rfqCreated'))
      navigate(`/rfqs/${rfq.id}`)
    },
    onError: (err) => {
      toast.error(err?.problem?.detail || t('createRfq.couldNotCreateThe'))
    },
  })

  const submit = useCallback(
    (publishImmediately) => (data) => {
      createMutation.mutate({
        title: data.title,
        // derived from the first line item instead of asking the user twice
        targetCategoryId: data.items[0]?.categoryId || undefined,
        deliveryGovernorate: data.deliveryGovernorate,
        // city is optional in the UI; fall back to the governorate so the API still gets a value
        deliveryCity: data.deliveryCity?.trim() || data.deliveryGovernorate,
        deliveryAddress: data.deliveryAddress,
        closingDateUtc: new Date(data.closingDateUtc).toISOString(),
        requiredDeliveryDateUtc: data.requiredDeliveryDateUtc
          ? new Date(data.requiredDeliveryDateUtc).toISOString()
          : undefined,
        targetBudget: data.targetBudget || undefined,
        currency: 'EGP',
        notes: data.notes?.trim() || undefined,
        publishImmediately,
        targetSupplierCompanyId: prefilled?.targetSupplierId || undefined,
        items: data.items.map((item) => ({
          categoryId: item.categoryId,
          materialId: item.materialId || undefined,
          materialName: item.materialName,
          specifications: item.specifications,
          quantity: item.quantity,
          unitOfMeasureId: item.unitOfMeasureId || undefined,
          targetPricePerUnit: item.targetPricePerUnit || undefined,
          specValues: cleanSpecValues(item, templates, flatCategories),
        })),
      })
    },
    [createMutation, prefilled, templates, flatCategories]
  )

  if (isSupplierOnly || !canManageRfqs) {
    return (
      <div className="text-center py-16">
        <p className="text-[#EF4444] mb-4 font-bold">
          {t('createRfq.suppliersCannotCreateRfqs')}
        </p>
        <Button variant="primary" onClick={() => navigate('/rfqs')}>
          {t('createRfq.browseRfqs')}
        </Button>
      </div>
    )
  }

  if (loadingCategories || loadingUnits) return <PageSpinner />

  const minDate = toDateInput(addDays(1))
  const isPending = createMutation.isPending
  const publishingNow = isPending && createMutation.variables?.publishImmediately

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={() => navigate('/rfqs')}
          className="mt-1 p-2 rounded-lg hover:bg-[#EAF4FF] text-[#64748B] hover:text-[#06245B] transition-colors"
          aria-label={t('common.back')}
        >
          <ArrowLeft size={20} className="rtl:rotate-180" />
        </button>
        <div>
          <h1 className="text-2xl font-bold text-[#06245B]">{t('createRfq.newRfq')}</h1>
          <p className="text-sm text-[#64748B] mt-1">
            {t('createRfq.tellSuppliersWhatYou')}
          </p>
        </div>
      </div>

      {/* Prefilled banner */}
      {isPrefilled && (
        <div className="p-4 rounded-2xl bg-[#EAF4FF] border border-blue-200/80 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#1266D6] text-white flex items-center justify-center shrink-0">
            <Package size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-bold text-[#06245B]">{prefilled.materialName || prefilled.materialCode}</h3>
              {prefilled.materialCode && prefilled.materialName && (
                <span className="font-mono text-xs text-[#06245B]/70">{prefilled.materialCode}</span>
              )}
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-md">
                <CheckCircle2 size={12} />
                {t('createRfq.preFilled')}
              </span>
              {prefilled.targetSupplierName && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#06245B] bg-white px-2 py-0.5 rounded-md border border-blue-200">
                  <Building2 size={12} className="text-[#1266D6]" />
                  {prefilled.targetSupplierName}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {t('createRfq.reviewTheDetailsAnd')}
            </p>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit(submit(false))} className="space-y-6" noValidate>
        {/* Basics */}
        <Card>
          <CardHeader title={t('createRfq.request')} />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <Input
                label={`${t('createRfq.title')} *`}
                placeholder={t('createRfq.eGPolyethyleneRaw')}
                {...register('title')}
                error={errors.title?.message}
              />
            </div>
            <Input
              type="date"
              label={`${t('createRfq.offersCloseOn')} *`}
              min={minDate}
              {...register('closingDateUtc')}
              error={errors.closingDateUtc?.message}
            />
          </div>
        </Card>

        {/* Delivery */}
        <Card>
          <CardHeader title={t('createRfq.delivery')} />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>{t('company.governorate')} *</label>
              <select {...register('deliveryGovernorate')} className={selectClass}>
                <option value="">{t('createRfq.selectGovernorate')}</option>
                {governorateOptions.map((g) => (
                  <option key={g.key} value={g.value}>
                    {g.label}
                  </option>
                ))}
              </select>
              {errors.deliveryGovernorate && (
                <p className="text-[#EF4444] text-xs mt-1">{errors.deliveryGovernorate.message}</p>
              )}
            </div>

            <Input
              label={t('createRfq.cityAreaOptional')}
              {...register('deliveryCity')}
            />

            <div className="md:col-span-2">
              <Input
                label={`${t('rfq.deliveryAddress')} *`}
                placeholder={t('createRfq.streetDistrictOrFactory')}
                {...register('deliveryAddress')}
                error={errors.deliveryAddress?.message}
              />
            </div>
          </div>
        </Card>

        {/* Items */}
        <Card>
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-semibold text-[#06245B]">{t('createRfq.items')}</h2>
              <p className="text-sm text-[#64748B] mt-0.5">{t('createRfq.addTheMaterialsYou')}</p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              icon={<Plus size={16} />}
              onClick={() => append({ categoryId: '', materialId: '', materialName: '', specifications: '', quantity: '', unitOfMeasureId: '', targetPricePerUnit: '' })}
            >
              {t('createRfq.addItem')}
            </Button>
          </div>

          {(errors.items?.root?.message || errors.items?.message) && (
            <div className="flex items-center gap-2 p-3 bg-red-50 rounded-lg text-[#EF4444] text-sm mb-4">
              <AlertCircle size={16} />
              {errors.items?.root?.message || errors.items?.message}
            </div>
          )}

          <div className="space-y-4">
            {fields.map((field, index) => (
              <LineItemRow
                key={field.id}
                index={index}
                canRemove={fields.length > 1}
                onRemove={() => remove(index)}
                categories={flatCategories}
                templates={templates}
                units={units || []}
                isAr={isAr}
                register={register}
                errors={errors}
                setValue={setValue}
                watch={watch}
              />
            ))}
          </div>
        </Card>

        {/* Optional extras, collapsed by default */}
        <Card>
          <details className="group" open={Boolean(prefilled?.targetSupplierName)}>
            <summary className="cursor-pointer select-none font-semibold text-[#06245B] list-none flex items-center justify-between">
              <span>{t('createRfq.moreOptionsOptional')}</span>
              <span className="text-xs text-[#64748B] group-open:hidden">{t('createRfq.show')}</span>
            </summary>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
              <Input
                type="date"
                label={t('createRfq.requiredDeliveryDate')}
                min={minDate}
                {...register('requiredDeliveryDateUtc')}
                error={errors.requiredDeliveryDateUtc?.message}
              />
              <Input
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                label={t('createRfq.totalBudgetEgp')}
                {...register('targetBudget')}
                error={errors.targetBudget?.message}
              />
              <div className="md:col-span-2">
                <label className={labelClass}>{t('createRfq.notesForSuppliers')}</label>
                <textarea
                  {...register('notes')}
                  rows={3}
                  placeholder={t('createRfq.anySpecialRequirements')}
                  className={textareaClass}
                />
              </div>
            </div>
          </details>
        </Card>

        {sectorClosed && <ClosedSectorNotice />}

        {/* Actions: two explicit buttons instead of a checkbox */}
        <div className="sticky bottom-3 bg-white/95 backdrop-blur rounded-xl border border-[rgba(6,36,91,0.08)] shadow-lg p-4 flex flex-wrap items-center justify-end gap-3">
          <Button type="button" variant="ghost" onClick={() => navigate('/rfqs')} disabled={isPending}>
            {t('common.cancel')}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={handleSubmit(submit(false))}
            loading={isPending && !publishingNow}
            disabled={isPending}
          >
            {t('createRfq.saveAsDraft')}
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={handleSubmit(submit(true))}
            loading={publishingNow}
            disabled={isPending}
          >
            {t('rfq.publish')}
          </Button>
        </div>
      </form>
    </div>
  )
}