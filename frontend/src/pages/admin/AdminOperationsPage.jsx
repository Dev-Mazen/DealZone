import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ClipboardList, Download } from 'lucide-react'
import { adminService } from '../../shared/api/services/adminService'
import { useGovernorates } from '../../hooks/useGovernorates'
import { useTranslation } from '../../hooks/useTranslation'
import { useToast } from '../../hooks/useToast'
import { formatCurrency, formatDate, formatQuantity } from '../../utils/format'
import { orderStatusLabel } from '../../utils/orderStatus'

const fieldClass = 'h-9 px-2 rounded-lg border border-slate-200 text-sm bg-white text-[#1E293B]'
const STATUSES = ['Confirmed', 'DepositPaid', 'Delivered', 'Completed', 'Rated', 'Disputed', 'Cancelled', 'Legacy']

function Counter({ label, value, to }) {
  const body = (
    <div className="bg-white rounded-xl border border-slate-200 p-3 h-full">
      <p className="text-xs text-[#64748B]">{label}</p>
      <p className="text-2xl font-bold text-[#06245B]" dir="ltr">{value}</p>
    </div>
  )
  return to ? <Link to={to} className="block">{body}</Link> : body
}

function Pager({ data, setPage, t }) {
  if (!data || data.totalPages <= 1) return null
  return (
    <div className="flex items-center gap-3 text-sm">
      <button type="button" disabled={!data.hasPreviousPage} onClick={() => setPage((p) => p - 1)} className="px-3 h-8 rounded-lg border border-slate-200 disabled:opacity-50">
        {t('common.previous')}
      </button>
      <span dir="ltr" className="text-[#64748B]">{data.pageNumber} / {data.totalPages}</span>
      <button type="button" disabled={!data.hasNextPage} onClick={() => setPage((p) => p + 1)} className="px-3 h-8 rounded-lg border border-slate-200 disabled:opacity-50">
        {t('common.next')}
      </button>
    </div>
  )
}

/** Admin operations: dashboard counters, RFQs with no quote, and the deal log with CSV export (trade names only). */
export default function AdminOperationsPage() {
  const { t, language } = useTranslation()
  const isAr = language === 'ar'
  const toast = useToast()
  const { options: governorateOptions } = useGovernorates(isAr)

  const [nq, setNq] = useState({ sector: '', governorate: '', page: 1 })
  const [log, setLog] = useState({ sector: '', governorate: '', status: '', from: '', to: '', page: 1 })
  const [exporting, setExporting] = useState(false)

  const counters = useQuery({ queryKey: ['admin', 'reports', 'counters'], queryFn: adminService.getReportCounters })
  const sectors = useQuery({ queryKey: ['admin', 'sectors'], queryFn: adminService.getSectors })

  const nqFilter = { sectorCode: nq.sector || undefined, governorateCode: nq.governorate || undefined, pageNumber: nq.page, pageSize: 20 }
  const noQuote = useQuery({ queryKey: ['admin', 'reports', 'no-quote', nqFilter], queryFn: () => adminService.getNoQuoteRfqs(nqFilter) })

  const logFilter = {
    sectorCode: log.sector || undefined,
    governorateCode: log.governorate || undefined,
    status: log.status || undefined,
    fromUtc: log.from ? `${log.from}T00:00:00Z` : undefined,
    toUtc: log.to ? `${log.to}T23:59:59Z` : undefined,
  }
  const deals = useQuery({
    queryKey: ['admin', 'reports', 'deals', logFilter, log.page],
    queryFn: () => adminService.getDealLog({ ...logFilter, pageNumber: log.page, pageSize: 20 }),
  })

  const exportCsv = async () => {
    setExporting(true)
    try {
      const blob = await adminService.exportDealsCsv(logFilter)
      const url = window.URL.createObjectURL(new Blob([blob], { type: 'text/csv;charset=utf-8;' }))
      const link = document.createElement('a')
      link.href = url
      link.setAttribute('download', `dealzone-deals-${new Date().toISOString().slice(0, 10)}.csv`)
      document.body.appendChild(link)
      link.click()
      link.parentNode.removeChild(link)
    } catch {
      toast.error(t('admin.ops.exportError'))
    } finally {
      setExporting(false)
    }
  }

  const sectorSelect = (value, onChange) => (
    <select value={value} onChange={onChange} className={`${fieldClass} block mt-1`}>
      <option value="">{t('common.all')}</option>
      {(sectors.data || []).map((s) => <option key={s.id} value={s.code}>{isAr ? s.nameAr : s.nameEn}</option>)}
    </select>
  )
  const govSelect = (value, onChange) => (
    <select value={value} onChange={onChange} className={`${fieldClass} block mt-1`}>
      <option value="">{t('common.all')}</option>
      {governorateOptions.map((g) => <option key={g.code} value={g.code}>{g.label}</option>)}
    </select>
  )

  const c = counters.data
  const sectorName = (r) => (isAr ? r.sectorNameAr : r.sectorNameEn) || '—'
  const govName = (r) => governorateOptions.find((g) => g.code === r.governorateCode)?.label || r.governorateName

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold text-[#06245B] flex items-center gap-2"><ClipboardList size={18} /> {t('admin.ops.title')}</h2>
        <p className="text-sm text-[#64748B]">{t('admin.ops.subtitle')}</p>
      </div>

      {/* Counters */}
      <section aria-label={t('admin.ops.countersTitle')} className="space-y-2">
        {counters.isError && <p className="text-sm text-red-600">{t('admin.ops.loadError')}</p>}
        {c && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Counter label={t('admin.ops.newRfqs', { days: formatQuantity(c.newRfqsWindowDays, language) })} value={formatQuantity(c.newRfqs, language)} />
              <Counter label={t('admin.ops.pendingVerifications')} value={formatQuantity(c.pendingVerifications, language)} to="/admin/verification" />
              <Counter label={t('admin.ops.openDisputes')} value={formatQuantity(c.openDisputes, language)} to="/admin/disputes" />
              <Counter label={t('admin.ops.noQuoteRfqs', { hours: formatQuantity(c.noQuoteThresholdHours, language) })} value={formatQuantity(c.noQuoteRfqs, language)} />
            </div>
            <h3 className="text-sm font-bold text-[#06245B] pt-2">{t('admin.ops.dealsByStatus')}</h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {Object.entries(c.dealsByStatus).map(([status, n]) => (
                <Counter key={status} label={t(`orderStatus.${status}`)} value={formatQuantity(n, language)} />
              ))}
              {Object.keys(c.dealsByStatus).length === 0 && <p className="text-sm text-[#64748B]">{t('admin.ops.noDeals')}</p>}
            </div>
          </>
        )}
      </section>

      {/* RFQs with no quote */}
      <section className="space-y-3" aria-label={t('admin.ops.noQuoteTitle')}>
        <div>
          <h3 className="text-base font-bold text-[#06245B]">{t('admin.ops.noQuoteTitle')}</h3>
          <p className="text-sm text-[#64748B]">{t('admin.ops.noQuoteSubtitle', { hours: formatQuantity(noQuote.data?.thresholdHours ?? '', language) })}</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-[#64748B]">{t('admin.ops.sector')}{sectorSelect(nq.sector, (e) => setNq({ ...nq, sector: e.target.value, page: 1 }))}</label>
          <label className="text-xs text-[#64748B]">{t('admin.ops.governorate')}{govSelect(nq.governorate, (e) => setNq({ ...nq, governorate: e.target.value, page: 1 }))}</label>
        </div>
        {noQuote.isError && <p className="text-sm text-red-600">{t('admin.ops.loadError')}</p>}
        {noQuote.data && noQuote.data.items.items.length === 0 && <p className="text-sm text-[#64748B]">{t('admin.ops.noQuoteEmpty')}</p>}
        {noQuote.data && noQuote.data.items.items.length > 0 && (
          <div className="overflow-x-auto bg-white rounded-xl border border-slate-200">
            <table className="w-full text-sm">
              <thead className="bg-[#F4F7FB] text-[#64748B] text-xs">
                <tr>
                  <th className="text-start p-3">{t('admin.ops.rfq')}</th>
                  <th className="text-start p-3">{t('admin.ops.sector')}</th>
                  <th className="text-start p-3">{t('admin.ops.governorate')}</th>
                  <th className="text-start p-3">{t('admin.ops.buyer')}</th>
                  <th className="text-end p-3">{t('admin.ops.ageHours')}</th>
                </tr>
              </thead>
              <tbody>
                {noQuote.data.items.items.map((r) => (
                  <tr key={r.rfqId} className="border-t border-slate-100">
                    <td className="p-3" dir="ltr">
                      <Link to={`/rfqs/${r.rfqId}`} className="text-[#1266D6] hover:underline">{r.rfqNumber}</Link>
                    </td>
                    <td className="p-3">{sectorName(r)}</td>
                    <td className="p-3">{govName(r)}</td>
                    <td className="p-3">{r.buyerTradeName}</td>
                    <td className="p-3 text-end" dir="ltr">{formatQuantity(r.ageHours, language)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager data={noQuote.data?.items} setPage={(fn) => setNq((s) => ({ ...s, page: fn(s.page) }))} t={t} />
      </section>

      {/* Deal log */}
      <section className="space-y-3" aria-label={t('admin.ops.dealLogTitle')}>
        <div>
          <h3 className="text-base font-bold text-[#06245B]">{t('admin.ops.dealLogTitle')}</h3>
          <p className="text-sm text-[#64748B]">{t('admin.ops.dealLogSubtitle')}</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-[#64748B]">{t('admin.ops.sector')}{sectorSelect(log.sector, (e) => setLog({ ...log, sector: e.target.value, page: 1 }))}</label>
          <label className="text-xs text-[#64748B]">{t('admin.ops.governorate')}{govSelect(log.governorate, (e) => setLog({ ...log, governorate: e.target.value, page: 1 }))}</label>
          <label className="text-xs text-[#64748B]">
            {t('admin.ops.status')}
            <select value={log.status} onChange={(e) => setLog({ ...log, status: e.target.value, page: 1 })} className={`${fieldClass} block mt-1`}>
              <option value="">{t('common.all')}</option>
              {STATUSES.map((s) => <option key={s} value={s}>{t(`orderStatus.${s}`)}</option>)}
            </select>
          </label>
          <label className="text-xs text-[#64748B]">
            {t('admin.ops.from')}
            <input type="date" value={log.from} onChange={(e) => setLog({ ...log, from: e.target.value, page: 1 })} className={`${fieldClass} block mt-1`} />
          </label>
          <label className="text-xs text-[#64748B]">
            {t('admin.ops.to')}
            <input type="date" value={log.to} onChange={(e) => setLog({ ...log, to: e.target.value, page: 1 })} className={`${fieldClass} block mt-1`} />
          </label>
          <button type="button" onClick={exportCsv} disabled={exporting} className="px-3 h-9 rounded-lg bg-[#1266D6] text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60">
            <Download size={14} /> {t('admin.ops.exportCsv')}
          </button>
        </div>
        {deals.isError && <p className="text-sm text-red-600">{t('admin.ops.loadError')}</p>}
        {deals.data && deals.data.items.items.length === 0 && <p className="text-sm text-[#64748B]">{t('admin.ops.dealLogEmpty')}</p>}
        {deals.data && deals.data.items.items.length > 0 && (
          <>
            <p className="text-sm text-[#06245B] font-semibold">
              {t('admin.ops.totalValue')}: <span dir="ltr">{formatCurrency(deals.data.totalValue, language)}</span>
            </p>
            <div className="overflow-x-auto bg-white rounded-xl border border-slate-200">
              <table className="w-full text-sm">
                <thead className="bg-[#F4F7FB] text-[#64748B] text-xs">
                  <tr>
                    <th className="text-start p-3">{t('admin.ops.deal')}</th>
                    <th className="text-start p-3">{t('admin.ops.sector')}</th>
                    <th className="text-start p-3">{t('admin.ops.governorate')}</th>
                    <th className="text-start p-3">{t('admin.ops.buyer')}</th>
                    <th className="text-start p-3">{t('admin.ops.supplier')}</th>
                    <th className="text-end p-3">{t('admin.ops.value')}</th>
                    <th className="text-start p-3">{t('admin.ops.status')}</th>
                    <th className="text-start p-3">{t('common.date')}</th>
                  </tr>
                </thead>
                <tbody>
                  {deals.data.items.items.map((d) => (
                    <tr key={d.dealId} className="border-t border-slate-100">
                      <td className="p-3" dir="ltr"><Link to={`/deals/${d.dealId}`} className="text-[#1266D6] hover:underline">{d.dealNumber}</Link></td>
                      <td className="p-3">{sectorName(d)}</td>
                      <td className="p-3">{govName(d)}</td>
                      <td className="p-3">{d.buyerTradeName}</td>
                      <td className="p-3">{d.supplierTradeName}</td>
                      <td className="p-3 text-end" dir="ltr">{formatCurrency(d.value, language)}</td>
                      <td className="p-3">{orderStatusLabel(d.status, language)}</td>
                      <td className="p-3">{formatDate(d.createdAtUtc, language)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <Pager data={deals.data?.items} setPage={(fn) => setLog((s) => ({ ...s, page: fn(s.page) }))} t={t} />
      </section>
    </div>
  )
}
