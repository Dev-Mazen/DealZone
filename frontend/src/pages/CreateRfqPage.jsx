import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, Plus, Trash2, Package, CheckCircle2, Building2, Pencil, Copy } from 'lucide-react'
import { rfqService } from '../shared/api/services/rfqService'
import { catalogService } from '../shared/api/services/catalogService'
import { useGovernorates } from '../hooks/useGovernorates'
import { useSectors } from '../hooks/useSectors'
import { useTranslation } from '../hooks/useTranslation'
import { useFormat } from '../hooks/useFormat'
import { usePermissions } from '../hooks/usePermissions'
import { useToast } from '../hooks/useToast'
import ClosedSectorNotice from '../components/rfq/ClosedSectorNotice'
import { flattenCategories } from '../components/rfq/SpecFields'
import {
  ProgressBar, SectorCards, SpecField, QuantityControl, Chip, FieldShell, inputClass,
} from '../components/rfq/wizard/WizardFields'
import {
  initialState, newItem, validate, specFieldsOf, autoTitle, buildPayload, readDraft, writeDraft, clearDraft,
  rootIdOf, stateFromRfq, toDateInput, addDays, effectiveValue, displayValue, materialNameOf, unitLabel,
  CLOSING_DAY_CHOICES,
} from '../components/rfq/wizard/rfqWizard'
import PhotoPicker from '../components/photos/PhotoPicker'
import { usePhotoDrafts, uploadDrafts } from '../components/photos/usePhotoDrafts'
import { photoService } from '../shared/api/services/photoService'
import Button from '../components/ui/Button'
import Card from '../components/ui/Card'
import { PageSpinner } from '../components/ui/Spinner'

const textareaClass =
  'w-full px-3 py-2.5 rounded-xl border border-[rgba(6,36,91,0.15)] text-base focus:outline-none focus:border-[#1266D6] focus:ring-2 focus:ring-[#1266D6]/15 resize-none text-[#1E293B] placeholder:text-[#94A3B8]'

const UNIT_ALIASES = { m: 'meter', meter: 'meter', metre: 'meter', متر: 'meter', kg: 'kg', kilogram: 'kg', كيلو: 'kg', ton: 'ton' }

/** The prefilled product / supplier from navigation state or the URL (the product "Request a quote" button). */
function usePrefill() {
  const location = useLocation()
  const [searchParams] = useSearchParams()
  return useMemo(() => {
    const fromState = location.state?.prefilledMaterial
    if (fromState) return fromState
    const get = (k) => searchParams.get(k) || undefined
    const p = {
      materialId: get('materialId'), materialCode: get('materialCode'), materialName: get('materialName'),
      targetSupplierId: get('supplierId') || get('targetSupplierId'),
      targetSupplierName: get('supplierName') || get('targetSupplierName'),
      categoryId: get('catId'), unit: get('unit'), quantity: get('qty') ? Number(get('qty')) : undefined,
    }
    return Object.values(p).some(Boolean) ? p : null
  }, [location.state, searchParams])
}

function stateFromPrefill(prefilled, flat, normalizeGovernorate) {
  const s = initialState()
  if (!prefilled) return s
  const item = newItem()
  item.productName = prefilled.materialName || prefilled.materialCode || ''
  item.materialId = prefilled.materialId || ''
  item.categoryId = prefilled.categoryId || ''
  item.quantity = prefilled.quantity != null ? String(prefilled.quantity) : ''
  const unit = UNIT_ALIASES[String(prefilled.unit || '').toLowerCase()]
  if (unit) item.values.quantityUnit = unit
  return {
    ...s,
    sectorId: rootIdOf(flat, prefilled.categoryId),
    items: [item],
    governorate: normalizeGovernorate(prefilled.governorate),
    city: prefilled.city || '',
    targetSupplierId: prefilled.targetSupplierId || '',
    targetSupplierName: prefilled.targetSupplierName || '',
  }
}

/* -------------------------------- page ------------------------------- */

export default function CreateRfqPage() {
  const { t, language } = useTranslation()
  const isAr = language === 'ar'
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { canManageRfqs, isSupplierOnly } = usePermissions()
  const prefilled = usePrefill()
  const repeatId = searchParams.get('repeat')
  const { normalize } = useGovernorates(isAr)

  const { data: categories, isLoading: loadingCategories } = useQuery({
    queryKey: ['catalog', 'categories'], queryFn: () => catalogService.getCategories(),
  })
  const { data: templates, isLoading: loadingTemplates } = useQuery({
    queryKey: ['catalog', 'sector-templates', 'signed-in'], queryFn: () => catalogService.getSectorTemplates(),
  })
  const { data: units, isLoading: loadingUnits } = useQuery({
    queryKey: ['catalog', 'units'], queryFn: () => catalogService.getUnits(),
  })
  const { data: repeatRfq, isLoading: loadingRepeat } = useQuery({
    queryKey: ['rfqs', repeatId], queryFn: () => rfqService.get(repeatId), enabled: Boolean(repeatId),
  })

  const flat = useMemo(() => flattenCategories(categories), [categories])
  const start = useMemo(() => {
    if (loadingCategories || loadingTemplates || (repeatId && loadingRepeat)) return null
    if (repeatRfq) {
      const sectorId = rootIdOf(flat, repeatRfq.items?.[0]?.categoryId)
      const template = (templates || []).find((tpl) => tpl.sectorId === sectorId)
      return { state: stateFromRfq(repeatRfq, template, flat), source: 'repeat', draft: null }
    }
    if (prefilled) return { state: stateFromPrefill(prefilled, flat, normalize), source: 'product', draft: null }
    return { state: initialState(), source: 'new', draft: readDraft() }
    // The start state is computed once per data load; later edits live inside the wizard.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadingCategories, loadingTemplates, loadingRepeat, repeatRfq])

  if (isSupplierOnly || !canManageRfqs) {
    return (
      <div className="text-center py-16">
        <p className="text-[#EF4444] mb-4 font-bold">{t('createRfq.suppliersCannotCreateRfqs')}</p>
        <Button variant="primary" onClick={() => navigate('/rfqs')}>{t('createRfq.browseRfqs')}</Button>
      </div>
    )
  }
  if (!start || loadingUnits) return <PageSpinner />

  return (
    <RfqWizard
      key={repeatId || 'new'}
      start={start}
      prefilled={prefilled}
      templates={templates || []}
      units={units || []}
    />
  )
}

/* ------------------------------- wizard ------------------------------ */

const Row = ({ label, children }) => (
  <div className="flex gap-3 py-2 border-b border-[rgba(6,36,91,0.06)] last:border-0">
    <dt className="w-28 shrink-0 text-sm text-[#64748B]">{label}</dt>
    <dd className="text-sm font-medium text-[#1E293B] min-w-0 break-words">{children}</dd>
  </div>
)


function RfqWizard({ start, prefilled, templates, units }) {
  const { t, language } = useTranslation()
  const isAr = language === 'ar'
  const fmt = useFormat()
  const navigate = useNavigate()
  const toast = useToast()
  const { sectors } = useSectors()
  const { options: governorateOptions } = useGovernorates(isAr)

  const [state, setState] = useState(start.state)
  const [draft, setDraft] = useState(start.draft)
  const [tried, setTried] = useState({}) // step -> user pressed Next: show inline errors
  const topRef = useRef(null)
  const patch = (p) => setState((s) => ({ ...s, ...p }))
  const patchItem = (i, fn) => setState((s) => ({ ...s, items: s.items.map((it, k) => (k === i ? fn(it) : it)) }))
  const [editing, setEditing] = useState(0)

  const sector = sectors.find((s) => s.id === state.sectorId)
  const closed = sector ? !sector.isOpen : false
  const template = templates.find((tpl) => tpl.sectorId === state.sectorId) || null
  // A closed sector uses its own template like an open one; only a sector without any template falls back to free text.
  const freeText = Boolean(state.sectorId) && !template

  const generated = useMemo(
    () => autoTitle(state, template, freeText, isAr, t, (n) => fmt.number(n)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.items, state.description, state.sectorId, isAr, template, freeText]
  )
  const title = state.titleEdited ? state.title : generated
  const view = useMemo(() => ({ ...state, title }), [state, title])
  const errors = useMemo(() => validate(view, template, freeText), [view, template, freeText])
  const errorFor = (step, id) => (tried[step] || step === 2 ? errors.find((e) => e.step === step && e.id === id) : null)

  // auto-save the draft (never the address: the form does not ask for one)
  useEffect(() => {
    const id = setTimeout(() => writeDraft(state), 400)
    return () => clearTimeout(id)
  }, [state])

  useEffect(() => { topRef.current?.scrollIntoView?.({ block: 'start' }) }, [state.step])

  const photos = usePhotoDrafts()
  const createMutation = useMutation({
    mutationFn: async (data) => {
      const rfq = await rfqService.create(data)
      // Photos are optional: a photo that fails never undoes the request that was just saved.
      const failedPhotos = await uploadDrafts(photos, (file, onProgress) => photoService.uploadRfq(rfq.id, file, onProgress))
      return { rfq, failedPhotos }
    },
    onSuccess: ({ rfq, failedPhotos }) => {
      clearDraft()
      toast.success(t('createRfq.rfqCreated'))
      if (failedPhotos) toast.warning(t('photo.someFailed', { count: failedPhotos }))
      navigate(`/rfqs/${rfq.id}`)
    },
    onError: (err) => toast.error(err?.problem?.detail || t('createRfq.couldNotCreateThe')),
  })

  const stepErrors = (n) => errors.filter((e) => e.step === n)
  const goNext = () => {
    const n = state.step
    setTried((x) => ({ ...x, [n]: true }))
    if (stepErrors(n).length === 0) patch({ step: n + 1 })
  }
  const goTo = (n) => patch({ step: n })

  const send = () => {
    if (errors.length) return
    createMutation.mutate(buildPayload(view, { template, closed: freeText, isAr, t, units, sectorCategoryId: state.sectorId }))
  }

  const labelOfField = (f) => (isAr ? f.labelAr || f.labelEn : f.labelEn || f.labelAr)
  const fieldLabelFor = (e) => {
    const key = e.id.split('.')[1]
    const f = (template?.fields || []).find((x) => x.key === key)
    return f ? labelOfField(f) : ''
  }
  const reasonText = (e) => t(e.key, { field: fieldLabelFor(e), index: (e.params?.index ?? 0) + 1 })
  const inline = (step, id) => {
    const e = errorFor(step, id)
    return e ? reasonText(e) : null
  }

  const names = [t('wiz.step1.name'), t('wiz.step2.name'), t('wiz.step3.name')]
  const first = errors[0]
  const isPending = createMutation.isPending

  const chooseSector = (id) => {
    if (id === state.sectorId) return
    // values belong to the previous sector's template
    patch({ sectorId: id, items: state.items.map((it) => ({ ...it, values: {}, otherOn: {} })) })
  }

  /* ---------------- step 1 ---------------- */
  const renderItemFields = (item, i) => (
    <div className="space-y-6">
      {specFieldsOf(template).map((f) => (
        <SpecField
          key={f.key}
          field={f}
          item={item}
          isAr={isAr}
          errorId={`err-${i}-${f.key}`}
          error={inline(0, `item${i}.${f.key}`)}
          onValue={(v) => patchItem(i, (it) => ({ ...it, values: { ...it.values, [f.key]: v } }))}
          onOther={(on) => patchItem(i, (it) => ({ ...it, otherOn: { ...it.otherOn, [f.key]: on } }))}
        />
      ))}
    </div>
  )

  const itemSummary = (item) => {
    const bits = specFieldsOf(template)
      .map((f) => (effectiveValue(item, f) ? displayValue(f, item, isAr, t) : ''))
      .filter(Boolean)
    return bits.join(' · ') || t('wiz.itemEmpty')
  }

  const step1 = (
    <div className="space-y-6">
      <FieldShell label={t('wiz.step1.sector')} required error={inline(0, 'sector')} errorId="err-sector">
        <SectorCards sectors={sectors} value={state.sectorId} onChange={chooseSector} />
      </FieldShell>

      {closed && (
        <>
          <ClosedSectorNotice />
          <p className="text-sm text-[#64748B]">{t('wiz.sector.closedHint')}</p>
        </>
      )}

      {freeText && (
        <FieldShell label={t('wiz.closed.describe')} required error={inline(0, 'description')} errorId="err-description">
          <textarea
            rows={4}
            className={textareaClass}
            aria-label={t('wiz.closed.describe')}
            placeholder={t('wiz.closed.describePh')}
            maxLength={1000}
            value={state.description}
            onChange={(e) => patch({ description: e.target.value })}
          />
        </FieldShell>
      )}

      {state.sectorId && !freeText && (
        <>
          {prefilled?.materialName && (
            <div className="p-3 rounded-xl bg-[#EAF4FF] border border-blue-200/80 flex items-center gap-3">
              <Package size={18} className="text-[#1266D6] shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="font-bold text-[#06245B] truncate">{prefilled.materialName}</p>
                <p className="text-xs text-slate-500">{t('createRfq.reviewTheDetailsAnd')}</p>
              </div>
              <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            </div>
          )}
          {state.items.map((item, i) => {
            const open = i === editing || state.items.length === 1
            return (
              <Card key={item.id}>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-bold text-[#06245B]">{t('wiz.item', { n: i + 1 })}</h3>
                  <div className="flex items-center gap-1">
                    {!open && (
                      <button type="button" onClick={() => setEditing(i)} className="p-2 rounded-lg text-[#1266D6] hover:bg-[#EAF4FF]" aria-label={t('wiz.editItem')}>
                        <Pencil size={16} />
                      </button>
                    )}
                    {state.items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => { setState((s) => ({ ...s, items: s.items.filter((_, k) => k !== i) })); setEditing(0) }}
                        className="p-2 rounded-lg text-[#EF4444] hover:bg-red-50"
                        aria-label={t('wiz.removeItem')}
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </div>
                {open ? renderItemFields(item, i) : <p className="text-sm text-[#64748B]">{itemSummary(item)}</p>}
              </Card>
            )
          })}
          <Button
            variant="outline"
            icon={<Plus size={16} />}
            onClick={() => {
              setState((s) => ({ ...s, items: [...s.items, newItem()] }))
              setEditing(state.items.length)
            }}
          >
            {t('wiz.addItem')}
          </Button>
        </>
      )}

      {state.sectorId && (
        <FieldShell label={t('wiz.notes')}>
          <textarea
            rows={3}
            className={textareaClass}
            aria-label={t('wiz.notes')}
            placeholder={t('wiz.notesPh')}
            maxLength={2000}
            value={state.notes}
            onChange={(e) => patch({ notes: e.target.value })}
          />
        </FieldShell>
      )}
      <PhotoPicker
        items={photos.items}
        max={5}
        label={t('photo.rfq.label')}
        hint={t('photo.rfq.hint')}
        onAdd={photos.add}
        onRemove={photos.remove}
        disabled={createMutation.isPending}
      />
    </div>
  )

  /* ---------------- step 2 ---------------- */
  const closingDate = addDays(state.closingDays)
  const selectedGovernorate = state.governorate // form value (English name), shown through the option labels
  const step2 = (
    <div className="space-y-6">
      {(freeText ? state.items.slice(0, 1) : state.items).map((item, i) => (
        <QuantityControl
          key={item.id}
          item={item}
          template={template}
          isAr={isAr}
          label={state.items.length > 1 && !freeText ? t('wiz.qtyFor', { item: t('wiz.item', { n: i + 1 }) }) : t('wiz.qty')}
          errorId={`err-qty-${i}`}
          error={inline(1, `item${i}.quantity`)}
          onQuantity={(v) => patchItem(i, (it) => ({ ...it, quantity: v }))}
          onUnit={(v) => patchItem(i, (it) => ({ ...it, values: { ...it.values, quantityUnit: v } }))}
        />
      ))}

      <FieldShell label={t('wiz.where')} required error={inline(1, 'governorate')} errorId="err-governorate">
        <div className="space-y-3">
          <select
            className={inputClass}
            aria-label={t('wiz.governorate')}
            value={selectedGovernorate}
            onChange={(e) => patch({ governorate: e.target.value })}
          >
            <option value="">{t('createRfq.selectGovernorate')}</option>
            {governorateOptions.map((g) => <option key={g.key} value={g.value}>{g.label}</option>)}
          </select>
          <input
            className={inputClass}
            aria-label={t('wiz.city')}
            placeholder={t('wiz.city')}
            maxLength={100}
            value={state.city}
            onChange={(e) => patch({ city: e.target.value })}
          />
          <p className="text-xs text-[#64748B]">{t('wiz.addressLater')}</p>
        </div>
      </FieldShell>

      <FieldShell label={t('wiz.deadline')} required>
        <div className="flex flex-wrap gap-2">
          {CLOSING_DAY_CHOICES.map((d) => (
            <Chip key={d} selected={state.closingDays === d} onClick={() => patch({ closingDays: d })}>{t('wiz.days', { n: d })}</Chip>
          ))}
        </div>
        <p className="text-xs text-[#64748B] mt-2">{t('wiz.deadlineOn', { date: fmt.date(closingDate.toISOString()) })}</p>
      </FieldShell>

      <FieldShell label={t('wiz.neededBy')} error={inline(1, 'neededBy')} errorId="err-neededBy">
        <input
          type="date"
          className={inputClass}
          aria-label={t('wiz.neededBy')}
          min={toDateInput(addDays(state.closingDays))}
          value={state.neededBy}
          onChange={(e) => patch({ neededBy: e.target.value })}
        />
      </FieldShell>
    </div>
  )

  /* ---------------- step 3 ---------------- */
  const govLabel = governorateOptions.find((g) => g.value === state.governorate)?.label || state.governorate
  const place = [state.city.trim(), govLabel].filter(Boolean).join(isAr ? '، ' : ', ')
  const step3 = (
    <div className="space-y-5">
      <p className="text-sm text-[#64748B]">{t('wiz.review.intro')}</p>
      <Card>
        <h3 className="font-bold text-[#06245B] mb-2" data-testid="review-title">{title || '—'}</h3>
        <dl>
          <Row label={t('wiz.review.sector')}>{sector?.name}</Row>
          {freeText ? (
            <Row label={t('wiz.review.request')}>{state.description}</Row>
          ) : null}
          {(freeText ? state.items.slice(0, 1) : state.items).map((item, i) => (
            <div key={item.id} className="py-2 border-b border-[rgba(6,36,91,0.06)]">
              {!freeText && (
                <>
                  <p className="text-sm font-semibold text-[#06245B] mb-1">
                    {t('wiz.item', { n: i + 1 })}: {materialNameOf(item, template, isAr, t, t('wiz.fabricFallback'))}
                  </p>
                  <dl data-testid="spec-values" className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                    {specFieldsOf(template).map((f) => (
                      <div key={f.key} className="flex gap-1">
                        <dt className="text-[#64748B]">{isAr ? f.labelAr || f.labelEn : f.labelEn}:</dt>
                        <dd className="font-medium text-[#1E293B]">
                          {effectiveValue(item, f) ? displayValue(f, item, isAr, t) : t('wiz.notSpecified')}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </>
              )}
              <p className="text-sm mt-1">
                <span className="text-[#64748B]">{t('wiz.qty')}: </span>
                <span className="font-semibold">{fmt.number(Number(item.quantity) || 0)} {unitLabel(item, template, isAr, t)}</span>
              </p>
            </div>
          ))}
          <Row label={t('wiz.review.delivery')}>{place}</Row>
          <Row label={t('wiz.review.deadline')}>{fmt.date(closingDate.toISOString())}</Row>
          {state.neededBy && <Row label={t('wiz.review.neededBy')}>{fmt.date(new Date(state.neededBy).toISOString())}</Row>}
          {state.notes.trim() && <Row label={t('wiz.review.notes')}>{state.notes}</Row>}
        </dl>
      </Card>
      {closed && <ClosedSectorNotice />}
      <FieldShell label={t('wiz.review.title')} required hint={t('wiz.review.titleHint')} error={inline(2, 'title')} errorId="err-title">
        <input
          className={inputClass}
          aria-label={t('wiz.review.title')}
          maxLength={200}
          value={title}
          onChange={(e) => patch({ title: e.target.value, titleEdited: true })}
        />
      </FieldShell>
    </div>
  )

  const steps = [step1, step2, step3]
  const blockedReason = first ? reasonText(first) : null

  return (
    <div ref={topRef} className="scroll-mt-20 max-w-2xl mx-auto space-y-5 animate-fade-in pb-28">
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={() => (state.step > 0 ? goTo(state.step - 1) : navigate('/rfqs'))}
          className="mt-0.5 p-2 rounded-lg hover:bg-[#EAF4FF] text-[#64748B] hover:text-[#06245B]"
          aria-label={t('common.back')}
        >
          <ArrowLeft size={20} className="rtl:rotate-180" />
        </button>
        <div>
          <h1 className="text-xl font-bold text-[#06245B]">{t('wiz.title')}</h1>
          {start.source === 'repeat' && (
            <p className="text-sm text-[#1266D6] mt-1 flex items-center gap-1"><Copy size={14} />{t('wiz.repeat.banner')}</p>
          )}
          {prefilled?.targetSupplierName && (
            <p className="text-sm text-[#06245B] mt-1 flex items-center gap-1">
              <Building2 size={14} className="text-[#1266D6]" />{prefilled.targetSupplierName}
            </p>
          )}
        </div>
      </div>

      {draft && (
        <div role="status" className="rounded-xl border border-[#1266D6]/30 bg-[#EAF4FF] p-4 space-y-3" data-testid="draft-banner">
          <p className="text-sm font-medium text-[#06245B]">{t('wiz.draft.found')}</p>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => { setState({ ...draft, titleEdited: Boolean(draft.titleEdited) }); setDraft(null) }}>{t('wiz.draft.restore')}</Button>
            <Button size="sm" variant="outline" onClick={() => { clearDraft(); setDraft(null) }}>{t('wiz.draft.discard')}</Button>
          </div>
        </div>
      )}

      <ProgressBar step={state.step} names={names} />

      {steps[state.step]}

      <div className="fixed bottom-0 inset-x-0 z-20 bg-white/95 backdrop-blur border-t border-[rgba(6,36,91,0.1)] p-3">
        <div className="max-w-2xl mx-auto space-y-2">
          {state.step === 2 && blockedReason && (
            <p role="alert" className="text-sm text-[#DC2626]" data-testid="send-blocked">
              {t('wiz.sendBlocked', { reason: blockedReason })}{' '}
              <button type="button" className="underline font-semibold" onClick={() => goTo(first.step)}>{t('wiz.fixIt')}</button>
            </p>
          )}
          <div className="flex gap-3">
            {state.step > 0 && (
              <Button variant="outline" size="lg" onClick={() => goTo(state.step - 1)} disabled={isPending}>{t('wiz.back')}</Button>
            )}
            {state.step < 2 ? (
              <Button variant="primary" size="lg" className="flex-1" iconEnd={<ArrowRight size={18} className="rtl:rotate-180" />} onClick={goNext}>
                {t('wiz.next')}
              </Button>
            ) : (
              <Button variant="primary" size="lg" className="flex-1" onClick={send} loading={isPending} disabled={isPending || errors.length > 0}>
                {t('wiz.send')}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
