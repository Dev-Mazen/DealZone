import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Inbox } from 'lucide-react'
import { adminService } from '../../shared/api/services/adminService'
import { useTranslation } from '../../hooks/useTranslation'
import { useGovernorates } from '../../hooks/useGovernorates'
import { formatDate, formatQuantity } from '../../utils/format'

const fieldClass = 'h-9 px-2 rounded-lg border border-slate-200 text-sm bg-white text-[#1E293B]'

/**
 * Demand that arrived while a sector was closed (the Stage-Gate demand test).
 * Trade name only: no contact data is returned by the API.
 */
export default function ClosedSectorDemand({ sectors = [] }) {
  const { t, language } = useTranslation()
  const isAr = language === 'ar'
  const { label: govLabel } = useGovernorates(isAr)
  const [sectorId, setSectorId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(1)

  const filter = {
    sectorId: sectorId || undefined,
    fromUtc: from ? `${from}T00:00:00Z` : undefined,
    toUtc: to ? `${to}T23:59:59Z` : undefined,
    pageNumber: page,
    pageSize: 20,
  }
  const { data, isLoading, isError } = useQuery({
    queryKey: ['admin', 'sectors', 'demand', filter],
    queryFn: () => adminService.getClosedSectorDemand(filter),
  })

  const change = (setter) => (e) => {
    setter(e.target.value)
    setPage(1)
  }

  return (
    <section className="space-y-3" aria-label={t('admin.demand.title')}>
      <div>
        <h3 className="text-base font-bold text-[#06245B] flex items-center gap-2">
          <Inbox size={16} /> {t('admin.demand.title')}
        </h3>
        <p className="text-sm text-[#64748B]">{t('admin.demand.subtitle')}</p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-[#64748B]">
          {t('admin.demand.sector')}
          <select value={sectorId} onChange={change(setSectorId)} className={`${fieldClass} block mt-1`}>
            <option value="">{t('common.all')}</option>
            {sectors.map((s) => (
              <option key={s.id} value={s.id}>{isAr ? s.nameAr : s.nameEn}</option>
            ))}
          </select>
        </label>
        <label className="text-xs text-[#64748B]">
          {t('admin.demand.from')}
          <input type="date" value={from} onChange={change(setFrom)} className={`${fieldClass} block mt-1`} />
        </label>
        <label className="text-xs text-[#64748B]">
          {t('admin.demand.to')}
          <input type="date" value={to} onChange={change(setTo)} className={`${fieldClass} block mt-1`} />
        </label>
      </div>

      {isLoading && <p className="text-sm text-[#64748B]">{t('common.loading')}</p>}
      {isError && <p className="text-sm text-red-600">{t('admin.demand.loadError')}</p>}
      {data && data.items.length === 0 && <p className="text-sm text-[#64748B]">{t('admin.demand.empty')}</p>}

      {data && data.items.length > 0 && (
        <div className="overflow-x-auto bg-white rounded-xl border border-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-[#F4F7FB] text-[#64748B] text-xs">
              <tr>
                <th className="text-start p-3">{t('admin.demand.sector')}</th>
                <th className="text-start p-3">{t('admin.demand.material')}</th>
                <th className="text-end p-3">{t('admin.demand.quantity')}</th>
                <th className="text-start p-3">{t('admin.demand.governorate')}</th>
                <th className="text-start p-3">{t('admin.demand.buyer')}</th>
                <th className="text-start p-3">{t('common.date')}</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((r) => (
                <tr key={r.rfqId} className="border-t border-slate-100">
                  <td className="p-3 font-medium text-[#06245B]">{isAr ? r.sectorNameAr : r.sectorNameEn}</td>
                  <td className="p-3">
                    {r.materialName}
                    {r.itemCount > 1 && <span className="text-xs text-[#64748B]"> +{r.itemCount - 1}</span>}
                  </td>
                  <td className="p-3 text-end" dir="ltr">
                    {formatQuantity(r.quantity, language)} {(isAr ? r.unitNameAr : r.unitNameEn) || r.unitCode}
                  </td>
                  <td className="p-3">{govLabel(r.deliveryGovernorate)}</td>
                  <td className="p-3">{r.buyerTradeName}</td>
                  <td className="p-3">{formatDate(r.submittedAtUtc, language)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && data.totalPages > 1 && (
        <div className="flex items-center gap-3 text-sm">
          <button type="button" disabled={!data.hasPreviousPage} onClick={() => setPage((p) => p - 1)} className="px-3 h-8 rounded-lg border border-slate-200 disabled:opacity-50">
            {t('common.previous')}
          </button>
          <span dir="ltr" className="text-[#64748B]">{data.pageNumber} / {data.totalPages}</span>
          <button type="button" disabled={!data.hasNextPage} onClick={() => setPage((p) => p + 1)} className="px-3 h-8 rounded-lg border border-slate-200 disabled:opacity-50">
            {t('common.next')}
          </button>
        </div>
      )}
    </section>
  )
}
