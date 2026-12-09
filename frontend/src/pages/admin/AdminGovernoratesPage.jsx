import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { MapPin } from 'lucide-react'
import { adminService } from '../../shared/api/services/adminService'
import { catalogService } from '../../shared/api/services/catalogService'
import { useTranslation } from '../../hooks/useTranslation'
import { formatQuantity } from '../../utils/format'

/** Admin KPI: RFQs per delivery governorate and the share that received quotes (filter by date and sector). */
export default function AdminGovernoratesPage() {
  const { t, language } = useTranslation()
  const isAr = language === 'ar'
  const formatNumber = (v) => formatQuantity(v, language)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [sector, setSector] = useState('')

  const params = useMemo(
    () => ({
      fromDate: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
      // "to" is inclusive in the UI: send the start of the next day
      toDate: to ? new Date(new Date(`${to}T00:00:00`).getTime() + 86400000).toISOString() : undefined,
      sector: sector || undefined,
    }),
    [from, to, sector]
  )

  const { data, isLoading, isError } = useQuery({
    queryKey: ['admin', 'governorate-stats', params],
    queryFn: () => adminService.getGovernorateStats(params),
  })
  const { data: categories = [] } = useQuery({ queryKey: ['catalog', 'categories'], queryFn: catalogService.getCategories, staleTime: 10 * 60 * 1000 })
  const sectors = categories.filter((c) => !c.parentCategoryId)

  const name = (row) => (row.code ? (isAr ? row.nameAr : row.nameEn) : `${row.rawName} (${t('admin.gov.unmapped')})`)
  const share = (v) => (v == null ? '—' : `${formatNumber(v)}%`)
  const field = 'h-9 px-3 rounded-lg border border-slate-200 text-sm bg-white'

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-[#06245B] flex items-center gap-2">
          <MapPin size={18} /> {t('admin.gov.title')}
        </h2>
        <p className="text-sm text-[#64748B]">{t('admin.gov.subtitle')}</p>
      </div>

      <div className="flex flex-wrap items-end gap-3 bg-white rounded-xl border border-slate-200 p-3">
        <label className="text-xs text-[#64748B] flex flex-col gap-1">
          {t('admin.gov.from')}
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={field} />
        </label>
        <label className="text-xs text-[#64748B] flex flex-col gap-1">
          {t('admin.gov.to')}
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={field} />
        </label>
        <label className="text-xs text-[#64748B] flex flex-col gap-1">
          {t('admin.gov.sector')}
          <select value={sector} onChange={(e) => setSector(e.target.value)} className={field}>
            <option value="">{t('admin.gov.allSectors')}</option>
            {sectors.map((s) => (
              <option key={s.id} value={s.code}>{isAr ? s.nameAr : s.nameEn}</option>
            ))}
          </select>
        </label>
        {data && (
          <div className="ms-auto text-sm text-[#06245B]">
            {t('admin.gov.total')}: <b>{formatNumber(data.totalRfqs)}</b> · {t('admin.gov.withQuotes')}: <b>{formatNumber(data.totalWithQuotes)}</b>
          </div>
        )}
      </div>

      {isLoading && <p className="text-sm text-[#64748B]">{t('common.loading')}</p>}
      {isError && <p className="text-sm text-red-600">{t('admin.gov.error')}</p>}
      {data && (
        <div className="overflow-x-auto bg-white rounded-xl border border-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-[#F4F7FB] text-[#64748B] text-xs">
              <tr>
                <th className="text-start p-3">{t('admin.gov.governorate')}</th>
                <th className="text-end p-3">{t('admin.gov.rfqs')}</th>
                <th className="text-end p-3">{t('admin.gov.withQuotes')}</th>
                <th className="text-end p-3">{t('admin.gov.share')}</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row) => (
                <tr key={row.code || `raw:${row.rawName}`} className={`border-t border-slate-100 ${row.rfqCount === 0 ? 'text-slate-400' : ''}`}>
                  <td className="p-3">{name(row)}</td>
                  <td className="p-3 text-end" dir="ltr">{formatNumber(row.rfqCount)}</td>
                  <td className="p-3 text-end" dir="ltr">{formatNumber(row.rfqsWithQuotes)}</td>
                  <td className="p-3 text-end" dir="ltr">{share(row.quotedSharePercent)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
