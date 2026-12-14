import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Percent } from 'lucide-react'
import { adminService } from '../../shared/api/services/adminService'
import { useTranslation } from '../../hooks/useTranslation'
import { useToast } from '../../hooks/useToast'
import { formatCurrency, formatDateTime } from '../../utils/format'
import DemoFillButton from '../../components/common/DemoAutofill'

const toNumberOrNull = (v) => {
  const s = String(v ?? '').trim()
  return s === '' ? null : Number(s)
}
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100

/** Same arithmetic as the backend calculator (rate of the deal, then clamped to min/max). Preview only. */
function estimate(dealValue, form) {
  const value = toNumberOrNull(dealValue)
  const rate = toNumberOrNull(form.ratePercent)
  if (value == null || value <= 0 || rate == null || rate <= 0) return null
  let commission = round2((value * rate) / 100)
  const min = toNumberOrNull(form.minAmount)
  const max = toNumberOrNull(form.maxAmount)
  if (min != null && commission < min) commission = min
  if (max != null && commission > max) commission = max
  const vatRate = form.vatRegistered ? (toNumberOrNull(form.vatRatePercent) ?? 0) : 0
  const vat = round2((commission * vatRate) / 100)
  return { commission, vat, vatRate, total: round2(commission + vat) }
}

const AUDIT_FIELDS = [
  'commissionEnabled', 'ratePercent', 'minAmount', 'maxAmount', 'freeDeals', 'vatRegistered', 'vatRatePercent',
]

function parseJson(text) {
  try { return JSON.parse(text) } catch { return {} }
}

/** Admin commission and tax settings. No default numbers; the company is not VAT-registered until the admin says so. */
export default function AdminCommissionPage() {
  const { t, language } = useTranslation()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [form, setForm] = useState({
    commissionEnabled: false, ratePercent: '', minAmount: '', maxAmount: '', freeDeals: '',
    vatRegistered: false, vatRatePercent: '',
  })
  const [sample, setSample] = useState('')

  const { data, isLoading, isError } = useQuery({
    queryKey: ['admin', 'commission'],
    queryFn: adminService.getCommission,
  })
  const { data: audit } = useQuery({
    queryKey: ['admin', 'commission', 'audit'],
    queryFn: () => adminService.getCommissionAudit(20),
  })

  useEffect(() => {
    if (!data) return
    setForm({
      commissionEnabled: !!data.featureEnabled,
      ratePercent: data.ratePercent ?? '',
      minAmount: data.minAmount ?? '',
      maxAmount: data.maxAmount ?? '',
      freeDeals: data.freeDeals ?? '',
      vatRegistered: !!data.vatRegistered,
      vatRatePercent: data.vatRatePercent ?? '',
    })
  }, [data])

  const mutation = useMutation({
    mutationFn: () => adminService.updateCommission({
      ratePercent: toNumberOrNull(form.ratePercent),
      minAmount: toNumberOrNull(form.minAmount),
      maxAmount: toNumberOrNull(form.maxAmount),
      freeDeals: toNumberOrNull(form.freeDeals),
      commissionEnabled: form.commissionEnabled,
      vatRegistered: form.vatRegistered,
      vatRatePercent: toNumberOrNull(form.vatRatePercent),
    }),
    onSuccess: () => {
      toast.success(t('admin.commission.saved'))
      queryClient.invalidateQueries({ queryKey: ['admin', 'commission'] })
    },
    onError: (err) => toast.error(err?.message || t('admin.commission.error')),
  })

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))
  const toggle = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.checked }))
  const fmt = (v) => formatDateTime(v, language)
  const money = (v) => formatCurrency(v, language)
  const preview = useMemo(() => estimate(sample, form), [sample, form])

  const field = (id, label, hint, step, disabled = false) => (
    <label key={id} className="block">
      <span className="text-xs font-semibold text-[#06245B]">{label}</span>
      <input
        id={id} type="number" min="0" step={step} inputMode="decimal" dir="ltr"
        value={form[id]} onChange={set(id)} disabled={disabled}
        className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-200 text-sm disabled:bg-slate-50 disabled:text-slate-400"
      />
      <span className="text-[11px] text-[#64748B]">{hint}</span>
    </label>
  )

  const switchRow = (id, label, hint) => (
    <label key={id} htmlFor={id} className="sm:col-span-2 flex items-start gap-3 rounded-lg bg-[#F4F7FB] p-3 cursor-pointer">
      <input id={id} type="checkbox" checked={form[id]} onChange={toggle(id)} className="mt-1 h-4 w-4" />
      <span>
        <span className="block text-sm font-semibold text-[#06245B]">{label}</span>
        <span className="block text-[11px] text-[#64748B]">{hint}</span>
      </span>
    </label>
  )

  const auditValue = (key, v) => {
    if (v === null || v === undefined) return t('admin.commission.auditEmptyValue')
    if (typeof v === 'boolean') return t(v ? 'admin.commission.auditOn' : 'admin.commission.auditOff')
    return String(v)
  }
  const auditChanges = (row) => {
    const before = parseJson(row.beforeJson)
    const after = parseJson(row.afterJson)
    return AUDIT_FIELDS
      .filter((k) => (before[k] ?? null) !== (after[k] ?? null))
      .map((k) => ({ key: k, from: auditValue(k, before[k]), to: auditValue(k, after[k]) }))
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-[#06245B] flex items-center gap-2">
          <Percent size={18} /> {t('admin.commission.title')}
        </h2>
        <p className="text-sm text-[#64748B]">{t('admin.commission.subtitle')}</p>
      </div>

      {isLoading && <p className="text-sm text-[#64748B]">{t('common.loading')}</p>}
      {isError && <p className="text-sm text-red-600">{t('admin.commission.loadError')}</p>}

      {data && (
        <>
          <div
            role="status"
            className={`rounded-xl border p-3 text-sm ${data.featureEnabled ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}
          >
            <p className="font-semibold">{t(data.featureEnabled ? 'admin.commission.stateOn' : 'admin.commission.stateOff')}</p>
            {!data.featureEnabled && <p className="text-xs mt-1">{t('admin.commission.offWhy')}</p>}
          </div>

          <form onSubmit={(e) => { e.preventDefault(); mutation.mutate() }} className="space-y-4">
            <DemoFillButton />
            <section className="bg-white rounded-xl border border-slate-200 p-4 grid gap-4 sm:grid-cols-2">
              <h3 className="sm:col-span-2 text-sm font-bold text-[#06245B]">{t('admin.commission.sectionCommission')}</h3>
              {switchRow('commissionEnabled', t('admin.commission.enable'), t('admin.commission.enableHint'))}
              {field('ratePercent', t('admin.commission.rate'), t('admin.commission.rateHint'), '0.01')}
              {field('freeDeals', t('admin.commission.freeDeals'), t('admin.commission.freeDealsHint'), '1')}
              {field('minAmount', t('admin.commission.min'), t('admin.commission.amountHint'), '0.01')}
              {field('maxAmount', t('admin.commission.max'), t('admin.commission.amountHint'), '0.01')}
              <p className="sm:col-span-2 text-[11px] text-[#64748B]">{t('admin.commission.whoPays')}</p>
            </section>

            <section className="bg-white rounded-xl border border-slate-200 p-4 grid gap-4 sm:grid-cols-2">
              <h3 className="sm:col-span-2 text-sm font-bold text-[#06245B]">{t('admin.commission.sectionVat')}</h3>
              {switchRow('vatRegistered', t('admin.commission.vatRegistered'), t('admin.commission.vatRegisteredHint'))}
              {field('vatRatePercent', t('admin.commission.vatRate'), t('admin.commission.vatRateHint'), '0.01', !form.vatRegistered)}
              {!form.vatRegistered && (
                <p className="self-end text-[11px] text-amber-700">{t('admin.commission.vatOffNote')}</p>
              )}
            </section>

            <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <h3 className="text-sm font-bold text-[#06245B]">{t('admin.commission.calcTitle')}</h3>
              <label className="block max-w-xs">
                <span className="text-xs font-semibold text-[#06245B]">{t('admin.commission.calcDealValue')}</span>
                <input
                  id="calcDealValue" type="number" min="0" step="0.01" inputMode="decimal" dir="ltr"
                  value={sample} onChange={(e) => setSample(e.target.value)}
                  className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
                />
              </label>
              {preview ? (
                <dl className="text-sm grid grid-cols-[1fr_auto] gap-y-1 max-w-sm">
                  <dt className="text-[#64748B]">{t('admin.commission.calcBuyerPays')}</dt>
                  <dd className="font-semibold" dir="ltr">{money(toNumberOrNull(sample))}</dd>
                  <dt className="text-[#64748B]">{t('admin.commission.calcCommission')}</dt>
                  <dd className="font-semibold" dir="ltr">{money(preview.commission)}</dd>
                  {preview.vatRate > 0 && (
                    <>
                      <dt className="text-[#64748B]">{t('admin.commission.calcVat')}</dt>
                      <dd className="font-semibold" dir="ltr">{money(preview.vat)}</dd>
                    </>
                  )}
                  <dt className="text-[#06245B] font-bold">{t('admin.commission.calcSupplierPays')}</dt>
                  <dd className="font-bold text-[#06245B]" dir="ltr">{money(preview.total)}</dd>
                </dl>
              ) : (
                <p className="text-xs text-[#64748B]">{t('admin.commission.calcEmpty')}</p>
              )}
              <p className="text-[11px] text-[#64748B]">{t('admin.commission.calcNote')}</p>
            </section>

            <div className="flex items-center gap-3">
              <button
                type="submit" disabled={mutation.isPending}
                className="px-4 h-10 rounded-lg bg-[#1266D6] text-white text-sm font-semibold disabled:opacity-60"
              >
                {t('admin.commission.save')}
              </button>
              <span className="text-xs text-[#64748B]">
                {t(`admin.commission.source.${data.source}`)}
                {data.updatedAtUtc ? ` · ${fmt(data.updatedAtUtc)}` : ''}
              </span>
            </div>
          </form>
        </>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <h3 className="p-3 text-sm font-bold text-[#06245B]">{t('admin.commission.auditTitle')}</h3>
        {audit && audit.length === 0 && <p className="px-3 pb-3 text-xs text-[#64748B]">{t('admin.commission.auditEmpty')}</p>}
        {audit && audit.length > 0 && (
          <table className="w-full text-xs">
            <thead className="bg-[#F4F7FB] text-[#64748B]">
              <tr>
                <th className="text-start p-2">{t('admin.commission.auditWhen')}</th>
                <th className="text-start p-2">{t('admin.commission.auditWhat')}</th>
              </tr>
            </thead>
            <tbody>
              {audit.map((a) => {
                const changes = auditChanges(a)
                return (
                  <tr key={a.id} className="border-t border-slate-100 align-top">
                    <td className="p-2 whitespace-nowrap">{fmt(a.changedAtUtc)}</td>
                    <td className="p-2">
                      {changes.length === 0 && <span className="text-[#64748B]">{t('admin.commission.auditNoChange')}</span>}
                      {changes.map((c) => (
                        <div key={c.key}>
                          <span className="font-semibold">{t(`admin.commission.field.${c.key}`)}</span>
                          {': '}
                          <span dir="ltr">{c.from}</span> → <span dir="ltr">{c.to}</span>
                        </div>
                      ))}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
