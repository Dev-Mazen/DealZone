import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, Plus, Trash2, Package, CheckCircle2, Building2, Pencil, Copy, AlertCircle, WifiOff } from 'lucide-react'
import { rfqService } from '../shared/api/services/rfqService'
import { catalogService } from '../shared/api/services/catalogService'
import { useGovernorates } from '../hooks/useGovernorates'
import { useSectors } from '../hooks/useSectors'
import { useAuthStore } from '../store/authStore'
import SectorChip from '../components/sector/SectorChip'
import { sectorWordingOf } from '../shared/sectorWording'
import { useTranslation, hasTranslation } from '../hooks/useTranslation'
import { useFormat } from '../hooks/useFormat'
import { usePermissions } from '../hooks/usePermissions'
import VerificationRequiredNotice from '../components/verification/VerificationRequiredNotice'
import { useToast } from '../hooks/useToast'
import ClosedSectorNotice from '../components/rfq/ClosedSectorNotice'
import { flattenCategories } from '../components/rfq/SpecFields'
import {
  ProgressBar, SectorCards, SpecField, QuantityControl, ClosingDaysField, NeededByField, FieldShell, inputClass, invalidClass,
} from '../components/rfq/wizard/WizardFields'
import {
  initialState, newItem, validate, specFieldsOf, autoTitle, buildPayload, readDraft, writeDraft, clearDraft,
  rootIdOf, stateFromRfq, toDateInput, addDays, effectiveValue, displayValue, materialNameOf, unitLabel,
  closingDaysOf, DEFAULT_CLOSING_DAYS, applySpecValues,
} from '../components/rfq/wizard/rfqWizard'
import { describeSubmitError } from '../components/rfq/wizard/rfqServerError'
import PhotoPicker from '../components/photos/PhotoPicker'
import { usePhotoDrafts, uploadDrafts } from '../components/photos/usePhotoDrafts'
import { photoService } from '../shared/api/services/photoService'
import Button from '../components/ui/Button'
import Card from '../components/ui/Card'
import { PageSpinner } from '../components/ui/Spinner'
import DemoFillButton from '../components/common/DemoAutofill'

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

function stateFromPrefill(prefilled, flat, normalizeGovernorate, templates = []) {
  const s = initialState()
  if (!prefilled) return s
  const item = newItem()
  // A product with template values fills the whole spec step; the sector's own template decides how each shows.
  const sectorId = rootIdOf(flat, prefilled.categoryId)
  if (prefilled.specValues) applySpecValues(item, prefilled.specValues, templates.find((tpl) => tpl.sectorId === sectorId))
  item.productName = prefilled.materialName || prefilled.materialCode || ''
  item.materialId = prefilled.materialId || ''
  item.categoryId = prefilled.categoryId || ''
  item.quantity = prefilled.quantity != null ? String(prefilled.quantity) : ''
  const unit = UNIT_ALIASES[String(prefilled.unit || '').toLowerCase()]
  if (unit) item.values.quantityUnit = unit
  return {
    ...s,
    sectorId,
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
  const { canManageRfqs, couldManageRfqs, isSupplierOnly } = usePermissions()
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
    if (prefilled) return { state: stateFromPrefill(prefilled, flat, normalize, templates || []), source: 'product', draft: null }
    return { state: initialState(), source: 'new', draft: readDraft() }
    // The start state is computed once per data load; later edits live inside the wizard.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadingCategories, loadingTemplates, loadingRepeat, repeatRfq])

  if (couldManageRfqs && !canManageRfqs) return <VerificationRequiredNotice />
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
  const [serverIssue, setServerIssue] = useState(null) // what the server said about the last Send (shown next to the fields)
  const [scrollTick, setScrollTick] = useState(0) // bump = scroll to the first error on screen
  const topRef = useRef(null)
  const barRef = useRef(null)
  // The action bar is drawn through a portal and pinned to the screen bottom (`fixed`), lined up with the form column.
  // It cannot live inside the page: the page transition wrapper has a transform (so `fixed` would scroll away with
  // the page) and html/body clip horizontal overflow (so `sticky` never sticks).
  const [bar, setBar] = useState({ left: 0, width: 0, height: 0 })
  useLayoutEffect(() => {
    const measure = () => {
      const r = topRef.current?.getBoundingClientRect()
      const height = barRef.current?.offsetHeight || 0
      if (!r) return
      const next = { left: Math.round(r.left), width: Math.round(r.width), height }
      setBar((b) => (b.left === next.left && b.width === next.width && b.height === next.height ? b : next))
    }
    measure()
    window.addEventListener('resize', measure)
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    if (ro) { ro.observe(topRef.current); if (barRef.current) ro.observe(barRef.current) }
    return () => { window.removeEventListener('resize', measure); ro?.disconnect() }
  }, [])
  // any edit makes the last server answer stale, so its messages go away (a step change alone keeps them)
  const patch = (p) => {
    if (Object.keys(p).some((k) => k !== 'step')) setServerIssue(null)
    setState((s) => ({ ...s, ...p }))
  }
  const patchItem = (i, fn) => {
    setServerIssue(null)
    setState((s) => ({ ...s, items: s.items.map((it, k) => (k === i ? fn(it) : it)) }))
  }
  const [editing, setEditing] = useState(0)

  // The company chose its sector at onboarding: the form does not ask for it again (old companies without one keep the picker).
  const companySectorId = useAuthStore((s) => s.user?.company?.sectorId)
  const lockedSector = companySectorId ? sectors.find((s) => s.id === companySectorId) || null : null
  const sector = sectors.find((s) => s.id === state.sectorId)
  const closed = sector ? !sector.isOpen : false
  const template = templates.find((tpl) => tpl.sectorId === state.sectorId) || null
  // A closed sector uses its own template like an open one; only a sector without any template falls back to free text.
  const freeText = Boolean(state.sectorId) && !template
  // Wording (what an item is called) comes from the sector template; a sector without wording gets the neutral texts.
  const wording = useMemo(() => sectorWordingOf(template?.wording, language, t), [template, language, t])
  const itemName = (n) => t('wiz.item', { n, noun: wording.itemNounCap })
  const closingN = closingDaysOf(state.closingDays)

  const generated = useMemo(
    () => autoTitle(state, template, freeText, isAr, t, (n) => fmt.number(n)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.items, state.description, state.sectorId, isAr, template, freeText]
  )
  const title = state.titleEdited ? state.title : generated
  const view = useMemo(() => ({ ...state, title }), [state, title])
  const errors = useMemo(() => validate(view, template, freeText), [view, template, freeText])
  const errorFor = (step, id) => (tried[step] || step === 2 ? errors.find((e) => e.step === step && e.id === id) : null)
  const serverText = (id) => serverIssue?.fields?.find((f) => f.id === id)?.text || null

  // auto-save the draft (never the address: the form does not ask for one)
  useEffect(() => {
    const id = setTimeout(() => writeDraft(state), 400)
    return () => clearTimeout(id)
  }, [state])

  useEffect(() => { topRef.current?.scrollIntoView?.({ block: 'start' }) }, [state.step])
  // after a refused Next / Send, bring the first error into view (on a phone it is usually off screen)
  useEffect(() => {
    if (!scrollTick) return
    const el = document.querySelector('[data-field-error]')
    if (el?.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [scrollTick])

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
    onError: (err) => {
      const issue = describeSubmitError(err, {
        t,
        codeText: (code) => (hasTranslation(code) ? t(code) : null),
        fieldLabel: (key) => fieldLabelOf(key),
        firstSpecKey: specFieldsOf(template)[0]?.key,
      })
      setServerIssue(issue)
      // show the fields of the step the user is on right away; otherwise the summary above Send points to them
      if (issue.fields.length) setTried((x) => ({ ...x, [issue.fields[0].step]: true }))
      setScrollTick((n) => n + 1)
    },
  })

  const stepErrors = (n) => errors.filter((e) => e.step === n)
  const goNext = () => {
    const n = state.step
    setTried((x) => ({ ...x, [n]: true }))
    if (stepErrors(n).length === 0) patch({ step: n + 1 })
    else setScrollTick((k) => k + 1)
  }
  const goTo = (n) => patch({ step: n })
  const goFix = (step) => { goTo(step); setScrollTick((k) => k + 1) }

  const send = () => {
    if (errors.length) return
    setServerIssue(null)
    createMutation.mutate(buildPayload(view, {
      template, closed: freeText, isAr, t, units, sectorCategoryId: state.sectorId,
      fallbackName: wording.itemNounCap,
    }))
  }

  const labelOfField = (f) => (isAr ? f.labelAr || f.labelEn : f.labelEn || f.labelAr)
  const fieldLabelOf = (key) => {
    const f = (template?.fields || []).find((x) => x.key === key)
    return f ? labelOfField(f) : ''
  }
  const fieldLabelFor = (e) => fieldLabelOf(e.id.split('.')[1])
  const reasonText = (e) => t(e.key, { ...(e.params || {}), field: fieldLabelFor(e), index: (e.params?.index ?? 0) + 1 })
  const inline = (step, id) => {
    const e = errorFor(step, id)
    return e ? reasonText(e) : serverText(id)
  }

  const names = [t('wiz.step1.name'), t('wiz.step2.name'), t('wiz.step3.name')]
  const first = errors[0]
  const isPending = createMutation.isPending

  const chooseSector = (id) => {
    if (id === state.sectorId) return
    // values belong to the previous sector's template
    patch({ sectorId: id, items: state.items.map((it) => ({ ...it, values: {}, otherOn: {} })) })
  }
  // A locked sector always wins over an older draft or a pre-filled form of another sector.
  useEffect(() => {
    if (lockedSector && state.sectorId !== lockedSector.id) chooseSector(lockedSector.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockedSector?.id, state.sectorId])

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

  const iconBtn = 'min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg'

  const step1 = (
    <div className="space-y-6">
      {lockedSector ? (
        <FieldShell label={t('wiz.step1.sector')} error={inline(0, 'sector')} errorId="err-sector">
          <SectorChip sector={lockedSector} />
          <p className="text-xs text-[#64748B] mt-2">{t('wiz.sector.lockedHint')}</p>
        </FieldShell>
      ) : (
        <FieldShell label={t('wiz.step1.sector')} required error={inline(0, 'sector')} errorId="err-sector">
          <SectorCards sectors={sectors} value={state.sectorId} onChange={chooseSector} />
        </FieldShell>
      )}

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
            className={`${textareaClass} ${invalidClass(inline(0, 'description'))}`}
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
                  <h3 className="font-bold text-[#06245B]">{itemName(i + 1)}</h3>
                  <div className="flex items-center">
                    {!open && (
                      <button type="button" onClick={() => setEditing(i)} className={`${iconBtn} text-[#1266D6] hover:bg-[#EAF4FF]`} aria-label={t('wiz.editItem')}>
                        <Pencil size={18} />
                      </button>
                    )}
                    {state.items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => { setState((s) => ({ ...s, items: s.items.filter((_, k) => k !== i) })); setEditing(0) }}
                        className={`${iconBtn} text-[#EF4444] hover:bg-red-50`}
                        aria-label={t('wiz.removeItem', { noun: wording.itemNoun })}
                      >
                        <Trash2 size={18} />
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
            {t('wiz.addItem', { noun: wording.itemNoun })}
          </Button>
        </>
      )}

      {/* a request described in free text already carries its own notes: no second box */}
      {state.sectorId && !freeText && (
        <FieldShell label={t('wiz.notes')} error={inline(0, 'notes')} errorId="err-notes">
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
      {state.sectorId && (
        <PhotoPicker
          items={photos.items}
          max={5}
          label={t('photo.rfq.label', { noun: wording.itemNoun })}
          hint={t('photo.rfq.hint')}
          onAdd={photos.add}
          onRemove={photos.remove}
          disabled={createMutation.isPending}
        />
      )}
    </div>
  )

  /* ---------------- step 2 ---------------- */
  const closingDate = addDays(closingN ?? DEFAULT_CLOSING_DAYS)
  const selectedGovernorate = state.governorate // form value (English name), shown through the option labels
  const govLabel = governorateOptions.find((g) => g.value === state.governorate)?.label || state.governorate
  const place = [state.city.trim(), govLabel].filter(Boolean).join(isAr ? '، ' : ', ')
  const govError = inline(1, 'governorate')

  // the live summary: what is being asked for, updated as the buyer types
  const summaryStrip = (
    <div className="rounded-xl bg-[#EAF4FF] border border-[#1266D6]/20 p-3 flex items-start gap-3" data-testid="live-summary">
      <Package size={18} className="text-[#1266D6] mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-xs text-[#64748B]">{t('wiz.summary.label')}</p>
        <p className="font-bold text-[#06245B] break-words">{title || '—'}</p>
        {place && <p className="text-sm text-[#475569] mt-0.5">{place}</p>}
      </div>
      <button type="button" onClick={() => goTo(0)} className="min-h-11 px-2 text-sm font-semibold text-[#1266D6] shrink-0">{t('wiz.edit')}</button>
    </div>
  )

  const step2 = (
    <div className="space-y-6">
      {summaryStrip}
      {(freeText ? state.items.slice(0, 1) : state.items).map((item, i) => (
        <QuantityControl
          key={item.id}
          item={item}
          template={template}
          isAr={isAr}
          label={state.items.length > 1 && !freeText ? t('wiz.qtyFor', { item: itemName(i + 1) }) : t('wiz.qty')}
          errorId={`err-qty-${i}`}
          error={inline(1, `item${i}.quantity`)}
          onQuantity={(v) => patchItem(i, (it) => ({ ...it, quantity: v }))}
          onUnit={(v) => patchItem(i, (it) => ({ ...it, values: { ...it.values, quantityUnit: v } }))}
        />
      ))}

      <FieldShell label={t('wiz.where')} required error={govError} errorId="err-governorate">
        <div className="space-y-3">
          <select
            className={`${inputClass} ${invalidClass(govError)}`}
            aria-label={t('wiz.governorate')}
            aria-invalid={govError ? true : undefined}
            aria-describedby={govError ? 'err-governorate' : undefined}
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
        </div>
      </FieldShell>

      <ClosingDaysField
        value={state.closingDays}
        onChange={(v) => patch({ closingDays: v })}
        dateText={t('wiz.deadlineOn', { date: fmt.date(closingDate.toISOString()) })}
        error={inline(1, 'closingDays')}
        errorId="err-closingDays"
        isAr={isAr}
      />

      <NeededByField
        value={state.neededBy}
        onChange={(v) => patch({ neededBy: v })}
        minDate={toDateInput(closingDate)}
        closingDays={closingN}
        error={inline(1, 'neededBy')}
        errorId="err-neededBy"
        isAr={isAr}
      />

      <p className="text-xs text-[#64748B]">{t('wiz.addressLater')}</p>
    </div>
  )

  /* ---------------- step 3 ---------------- */
  const editLink = (step) => (
    <button type="button" onClick={() => goTo(step)} className="min-h-11 px-2 text-sm font-semibold text-[#1266D6]">{t('wiz.edit')}</button>
  )
  const step3 = (
    <div className="space-y-5">
      <Card>
        <h3 className="font-bold text-lg text-[#06245B] mb-1 break-words" data-testid="review-title">{title || '—'}</h3>
        <dl>
          <Row label={t('wiz.review.sector')}>{sector?.name}</Row>
          {freeText ? (
            <Row label={t('wiz.review.request')}>{state.description}</Row>
          ) : null}
          {(freeText ? state.items.slice(0, 1) : state.items).map((item, i) => {
            const filled = specFieldsOf(template).filter((f) => effectiveValue(item, f))
            return (
              <div key={item.id} className="py-2 border-b border-[rgba(6,36,91,0.06)]">
                {!freeText && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-[#06245B]">
                        {itemName(i + 1)}: {materialNameOf(item, template, isAr, t, wording.itemNounCap)}
                      </p>
                      {editLink(0)}
                    </div>
                    {filled.length > 0 && (
                      <dl data-testid="spec-values" className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-x-4 gap-y-1 text-sm mt-1">
                        {filled.map((f) => (
                          <div key={f.key} className="flex gap-1">
                            <dt className="text-[#64748B]">{isAr ? f.labelAr || f.labelEn : f.labelEn}:</dt>
                            <dd className="font-medium text-[#1E293B]">{displayValue(f, item, isAr, t)}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                  </>
                )}
                <p className="text-sm mt-1">
                  <span className="text-[#64748B]">{t('wiz.qty')}: </span>
                  <span className="font-semibold">{fmt.number(Number(item.quantity) || 0)} {unitLabel(item, template, isAr, t)}</span>
                </p>
              </div>
            )
          })}
          <Row label={t('wiz.review.delivery')}>{place}</Row>
          <Row label={t('wiz.review.deadline')}>{fmt.date(closingDate.toISOString())}</Row>
          {state.neededBy && <Row label={t('wiz.review.neededBy')}>{fmt.date(new Date(`${state.neededBy}T12:00:00`).toISOString())}</Row>}
          {state.notes.trim() && <Row label={t('wiz.review.notes')}>{state.notes}</Row>}
          {photos.items.length > 0 && <Row label={t('wiz.review.photos')}>{t('photo.count', { count: photos.items.length, max: 5 })}</Row>}
        </dl>
        <div className="flex justify-end -mb-2">{editLink(1)}</div>
      </Card>
      {closed && <ClosedSectorNotice />}
      <FieldShell label={t('wiz.review.title')} required hint={t('wiz.review.titleHint')} error={inline(2, 'title')} errorId="err-title">
        <input
          className={`${inputClass} ${invalidClass(inline(2, 'title'))}`}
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
  const helpers = [t('wiz.step1.help'), t('wiz.step2.help'), t('wiz.step3.help')]
  const Issue = serverIssue?.kind === 'network' ? WifiOff : AlertCircle

  return (
    <div ref={topRef} data-demo-scope className="scroll-mt-20 max-w-2xl mx-auto space-y-5" style={{ paddingBottom: bar.height + 24 }}>
      <div className="flex items-start gap-1">
        <button
          type="button"
          onClick={() => (state.step > 0 ? goTo(state.step - 1) : navigate('/rfqs'))}
          className="min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg hover:bg-[#EAF4FF] text-[#64748B] hover:text-[#06245B]"
          aria-label={t('common.back')}
        >
          <ArrowLeft size={20} className="rtl:rotate-180" />
        </button>
        <div className="pt-2">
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

      <DemoFillButton />

      {draft && !state.sectorId && (
        <div role="status" className="rounded-xl border border-[#1266D6]/30 bg-[#EAF4FF] p-4 space-y-3" data-testid="draft-banner">
          <p className="text-sm font-medium text-[#06245B]">{t('wiz.draft.found')}</p>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => { setState({ ...draft, titleEdited: Boolean(draft.titleEdited) }); setDraft(null) }}>{t('wiz.draft.restore')}</Button>
            <Button size="sm" variant="outline" onClick={() => { clearDraft(); setDraft(null) }}>{t('wiz.draft.discard')}</Button>
          </div>
        </div>
      )}

      <ProgressBar step={state.step} names={names} helper={helpers[state.step]} />

      <div key={state.step} className="animate-fade-in">{steps[state.step]}</div>

      {createPortal(
      <div
        ref={barRef}
        className="fixed z-20 rounded-2xl border border-[rgba(6,36,91,0.1)] bg-white/95 backdrop-blur shadow-[0_8px_24px_rgba(6,36,91,0.14)] p-3 space-y-2"
        style={{ bottom: 'max(0.75rem, env(safe-area-inset-bottom))', ...(bar.width ? { left: bar.left, width: bar.width } : { left: 12, right: 12 }) }}
        data-testid="wizard-bar"
      >
        {serverIssue && (
          <div role="alert" className="flex gap-2 text-sm text-[#B91C1C] bg-red-50 rounded-lg p-2.5" data-testid="send-failed">
            <Issue size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
            <p className="min-w-0 flex-1">
              {serverIssue.message}
              {serverIssue.fields.length > 0 && (
                <>{' '}<button type="button" className="underline font-semibold" onClick={() => goFix(serverIssue.fields[0].step)}>{t('wiz.fixIt')}</button></>
              )}
            </p>
          </div>
        )}
        {state.step === 2 && blockedReason && !serverIssue && (
          <p role="alert" className="text-sm text-[#DC2626]" data-testid="send-blocked">
            {t('wiz.sendBlocked', { reason: blockedReason })}{' '}
            <button type="button" className="underline font-semibold" onClick={() => goFix(first.step)}>{t('wiz.fixIt')}</button>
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
              {isPending ? t('wiz.sending') : serverIssue?.kind === 'network' || serverIssue?.kind === 'server' ? t('wiz.retry') : t('wiz.send')}
            </Button>
          )}
        </div>
      </div>,
      document.body,
      )}
    </div>
  )
}
