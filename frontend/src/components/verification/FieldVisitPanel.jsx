import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, Check, CheckCircle2, Circle, MapPin } from 'lucide-react'
import { adminService } from '../../shared/api/services/adminService'
import { useTranslation } from '../../hooks/useTranslation'
import { useToast } from '../../hooks/useToast'
import { formatDateTime } from '../../utils/format'
import Card, { CardHeader } from '../ui/Card'
import Badge from '../ui/Badge'
import Button from '../ui/Button'
import DemoFillButton from '../common/DemoAutofill'

/** The 6 checklist points, in visit order. Names match the API (FieldVisitPoint). */
export const FIELD_VISIT_POINTS = ['ShopPhotoGps', 'OwnerIdentity', 'YearsActive', 'CustomerReferences', 'Sample', 'Invoices']

const inputClass =
  'w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#1266D6] bg-white text-slate-800'

/**
 * Item 14, level 2: the admin records the field visit point by point (date and admin name are stored by the API),
 * uploads the shop photo, then completes the visit. The owner's ID is only ticked: no number, no image.
 */
export default function FieldVisitPanel({ companyId, profileYears }) {
  const { t, language } = useTranslation()
  const toast = useToast()
  const qc = useQueryClient()
  const key = ['admin', 'field-visit', companyId]
  const [form, setForm] = useState({})

  const { data: visit } = useQuery({
    queryKey: key,
    queryFn: () => adminService.getFieldVisit(companyId),
    enabled: !!companyId,
  })

  const onError = (err) => toast.error(err?.message)
  const refresh = (data) => qc.setQueryData(key, data)

  const saveCheck = useMutation({
    mutationFn: (check) => adminService.recordFieldVisitCheck(companyId, check),
    onSuccess: (data) => {
      refresh(data)
      toast.success(t('fieldVisit.saved'))
    },
    onError,
  })
  const uploadPhoto = useMutation({
    mutationFn: (file) => adminService.uploadFieldVisitPhoto(companyId, file),
    onSuccess: refresh,
    onError,
  })
  const complete = useMutation({
    mutationFn: () => adminService.completeFieldVisit(companyId),
    onSuccess: (data) => {
      refresh(data)
      qc.invalidateQueries({ queryKey: ['admin', 'verification'] })
      toast.success(t('fieldVisit.completed'))
    },
    onError,
  })

  const checks = Object.fromEntries((visit?.checks || []).map((c) => [c.point, c]))
  const done = visit?.status === 'Completed'
  const field = (point, name) => form[point]?.[name] ?? ''
  const set = (point, name, value) => setForm((f) => ({ ...f, [point]: { ...f[point], [name]: value } }))
  const passed = (point) => form[point]?.passed ?? checks[point]?.passed ?? true

  const save = (point) => {
    const f = form[point] || {}
    const check = { point, passed: passed(point) }
    if (point === 'ShopPhotoGps') {
      check.latitude = f.latitude !== undefined && f.latitude !== '' ? Number(f.latitude) : visit?.latitude ?? null
      check.longitude = f.longitude !== undefined && f.longitude !== '' ? Number(f.longitude) : visit?.longitude ?? null
    }
    if (point === 'YearsActive') check.value = f.value ?? checks[point]?.value ?? (profileYears != null ? String(profileYears) : '')
    if (point === 'CustomerReferences' || point === 'Sample') check.value = f.value ?? checks[point]?.value ?? ''
    if (point === 'Invoices') check.issuesInvoices = f.invoices === 'yes' ? true : f.invoices === 'no' ? false : checks.Invoices?.value === 'yes' ? true : checks.Invoices?.value === 'no' ? false : null
    saveCheck.mutate(check)
  }

  const useMyLocation = () => {
    if (!navigator.geolocation) return
    navigator.geolocation.getCurrentPosition((pos) => {
      set('ShopPhotoGps', 'latitude', pos.coords.latitude.toFixed(6))
      set('ShopPhotoGps', 'longitude', pos.coords.longitude.toFixed(6))
    })
  }

  const viewPhoto = async () => {
    try {
      const blob = await adminService.getFieldVisitPhoto(companyId)
      window.open(URL.createObjectURL(blob), '_blank', 'noopener')
    } catch (err) {
      onError(err)
    }
  }

  const missing = visit?.missingPoints ?? FIELD_VISIT_POINTS

  return (
    <Card data-testid="field-visit-panel" data-demo-scope>
      <DemoFillButton className="mb-2" />
      <CardHeader
        title={t('fieldVisit.title')}
        subtitle={t('fieldVisit.subtitle')}
        action={visit && <Badge variant={done ? 'success' : 'info'}>{t(`fieldVisit.status.${visit.status}`)}</Badge>}
      />
      <ol className="space-y-3">
        {FIELD_VISIT_POINTS.map((point) => {
          const c = checks[point]
          return (
            <li key={point} className="border border-slate-100 rounded-xl p-3 space-y-2" data-testid={`fv-${point}`}>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="flex items-center gap-2 font-semibold text-sm text-[#06245B]">
                  {c?.passed ? <CheckCircle2 size={16} className="text-emerald-600" /> : <Circle size={16} className="text-slate-300" />}
                  {t(`fieldVisit.point.${point}`)}
                </span>
                <span className="text-[11px] text-[#64748B]">
                  {c ? t('fieldVisit.checkedBy', { name: c.checkedByName, date: formatDateTime(c.checkedAtUtc, language) }) : t('fieldVisit.notChecked')}
                </span>
              </div>

              {!done && (
                <div className="space-y-2">
                  {point === 'ShopPhotoGps' && (
                    <>
                      <label className="block text-xs text-slate-600">
                        <span className="flex items-center gap-1 mb-1"><Camera size={13} />{t('fieldVisit.photo')}</span>
                        <input type="file" accept="image/jpeg,image/png" onChange={(e) => e.target.files?.[0] && uploadPhoto.mutate(e.target.files[0])} />
                      </label>
                      {visit?.hasPhoto && (
                        <button type="button" className="text-xs text-[#1266D6] underline" onClick={viewPhoto}>
                          {t('fieldVisit.photoUploaded')} · {t('fieldVisit.viewPhoto')}
                        </button>
                      )}
                      <div className="grid grid-cols-2 gap-2">
                        <input dir="ltr" inputMode="decimal" className={inputClass} aria-label={t('fieldVisit.latitude')} placeholder={t('fieldVisit.latitude')}
                          value={field(point, 'latitude') || (form[point]?.latitude === undefined ? visit?.latitude ?? '' : '')} onChange={(e) => set(point, 'latitude', e.target.value)} />
                        <input dir="ltr" inputMode="decimal" className={inputClass} aria-label={t('fieldVisit.longitude')} placeholder={t('fieldVisit.longitude')}
                          value={field(point, 'longitude') || (form[point]?.longitude === undefined ? visit?.longitude ?? '' : '')} onChange={(e) => set(point, 'longitude', e.target.value)} />
                      </div>
                      <button type="button" className="text-xs text-[#1266D6] inline-flex items-center gap-1" onClick={useMyLocation}>
                        <MapPin size={12} />{t('fieldVisit.useMyLocation')}
                      </button>
                    </>
                  )}
                  {point === 'OwnerIdentity' && <p className="text-xs text-amber-700">{t('fieldVisit.ownerIdNote')}</p>}
                  {point === 'YearsActive' && (
                    <input type="number" min="0" className={inputClass} aria-label={t('fieldVisit.years')} placeholder={t('fieldVisit.years')}
                      value={field(point, 'value') || (form[point]?.value === undefined ? c?.value ?? (profileYears ?? '') : '')} onChange={(e) => set(point, 'value', e.target.value)} />
                  )}
                  {point === 'YearsActive' && c?.value == null && profileYears != null && (
                    <p className="text-[11px] text-[#64748B]" data-testid="years-prefilled-note">{t('fieldVisit.yearsPrefilled')}</p>
                  )}
                  {point === 'CustomerReferences' && (
                    <textarea rows={3} className={inputClass} aria-label={t('fieldVisit.references')} placeholder={t('fieldVisit.references')}
                      value={field(point, 'value') || (form[point]?.value === undefined ? (c?.value ?? '').split(' | ').join('\n') : '')} onChange={(e) => set(point, 'value', e.target.value)} />
                  )}
                  {point === 'Sample' && (
                    <input className={inputClass} aria-label={t('fieldVisit.sampleNote')} placeholder={t('fieldVisit.sampleNote')}
                      value={field(point, 'value') || (form[point]?.value === undefined ? c?.value ?? '' : '')} onChange={(e) => set(point, 'value', e.target.value)} />
                  )}
                  {point === 'Invoices' && (
                    <div className="flex gap-4 text-sm" role="radiogroup" aria-label={t('fieldVisit.point.Invoices')}>
                      {['yes', 'no'].map((v) => (
                        <label key={v} className="inline-flex items-center gap-1">
                          <input type="radio" name={`fv-invoices-${companyId}`} value={v}
                            checked={(form.Invoices?.invoices ?? c?.value) === v} onChange={() => set('Invoices', 'invoices', v)} />
                          {t(`profile.facts.${v}`)}
                        </label>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1 text-xs text-slate-700">
                      <input type="checkbox" checked={passed(point)} onChange={(e) => set(point, 'passed', e.target.checked)} />
                      {t('fieldVisit.passed')}
                    </label>
                    <Button type="button" size="xs" variant="outline" icon={<Check size={14} />} loading={saveCheck.isPending && saveCheck.variables?.point === point} onClick={() => save(point)}>
                      {t('fieldVisit.save')}
                    </Button>
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ol>

      {!done && (
        <div className="mt-4 pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3">
          <span className="text-xs text-[#64748B]">
            {missing.length > 0 && t('fieldVisit.missing', { points: missing.map((p) => t(`fieldVisit.point.${p}`)).join(t('common.listSeparator')) })}
          </span>
          <Button type="button" variant="primary" size="sm" disabled={missing.length > 0} loading={complete.isPending} onClick={() => complete.mutate()}>
            {t('fieldVisit.complete')}
          </Button>
        </div>
      )}
    </Card>
  )
}
