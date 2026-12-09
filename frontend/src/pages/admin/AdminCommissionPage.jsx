import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Percent } from 'lucide-react'
import { adminService } from '../../shared/api/services/adminService'
import { useTranslation } from '../../hooks/useTranslation'
import { useToast } from '../../hooks/useToast'
import { formatDateTime } from '../../utils/format'

const toNumberOrNull = (v) => {
  const s = String(v ?? '').trim()
  return s === '' ? null : Number(s)
}

/** Admin commission settings. The flag is OFF: values are stored but nothing is charged. No default numbers. */
export default function AdminCommissionPage() {
  const { t, language } = useTranslation()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [form, setForm] = useState({ ratePercent: '', minAmount: '', maxAmount: '', freeDeals: '' })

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
      ratePercent: data.ratePercent ?? '',
      minAmount: data.minAmount ?? '',
      maxAmount: data.maxAmount ?? '',
      freeDeals: data.freeDeals ?? '',
    })
  }, [data])

  const mutation = useMutation({
    mutationFn: () => adminService.updateCommission({
      ratePercent: toNumberOrNull(form.ratePercent),
      minAmount: toNumberOrNull(form.minAmount),
      maxAmount: toNumberOrNull(form.maxAmount),
      freeDeals: toNumberOrNull(form.freeDeals),
    }),
    onSuccess: () => {
      toast.success(t('admin.commission.saved'))
      queryClient.invalidateQueries({ queryKey: ['admin', 'commission'] })
    },
    onError: (err) => toast.error(err?.message || t('admin.commission.error')),
  })

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))
  const fmt = (v) => formatDateTime(v, language)
  const field = (id, label, hint, step) => (
    <label key={id} className="block">
      <span className="text-xs font-semibold text-[#06245B]">{label}</span>
      <input
        id={id} type="number" min="0" step={step} inputMode="decimal" dir="ltr"
        value={form[id]} onChange={set(id)}
        className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
      />
      <span className="text-[11px] text-[#64748B]">{hint}</span>
    </label>
  )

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

          <form
            onSubmit={(e) => { e.preventDefault(); mutation.mutate() }}
            className="bg-white rounded-xl border border-slate-200 p-4 grid gap-4 sm:grid-cols-2"
          >
            {field("ratePercent", t('admin.commission.rate'), t('admin.commission.rateHint'), "0.01")}
            {field("freeDeals", t('admin.commission.freeDeals'), t('admin.commission.freeDealsHint'), "1")}
            {field("minAmount", t('admin.commission.min'), t('admin.commission.amountHint'), "0.01")}
            {field("maxAmount", t('admin.commission.max'), t('admin.commission.amountHint'), "0.01")}
            <div className="sm:col-span-2 flex items-center gap-3">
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
                <th className="text-start p-2">{t('admin.commission.auditBefore')}</th>
                <th className="text-start p-2">{t('admin.commission.auditAfter')}</th>
              </tr>
            </thead>
            <tbody>
              {audit.map((a) => (
                <tr key={a.id} className="border-t border-slate-100">
                  <td className="p-2 whitespace-nowrap">{fmt(a.changedAtUtc)}</td>
                  <td className="p-2 font-mono" dir="ltr">{a.beforeJson}</td>
                  <td className="p-2 font-mono" dir="ltr">{a.afterJson}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
