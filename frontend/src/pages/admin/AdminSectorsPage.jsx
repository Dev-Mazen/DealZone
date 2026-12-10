import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Layers, Download } from 'lucide-react'
import { adminService } from '../../shared/api/services/adminService'
import { useTranslation } from '../../hooks/useTranslation'
import { useToast } from '../../hooks/useToast'
import { formatQuantity, formatDate } from '../../utils/format'
import ClosedSectorDemand from './ClosedSectorDemand'

/** Admin sector gate: open or close a sector (no code change). Shows the demand so the decision is informed. */
export default function AdminSectorsPage() {
  const { t, language } = useTranslation()
  const isAr = language === 'ar'
  const toast = useToast()
  const queryClient = useQueryClient()
  const formatNumber = (v) => formatQuantity(v, language)
  const [confirming, setConfirming] = useState(null) // { sector, open }

  const { data, isLoading, isError } = useQuery({
    queryKey: ['admin', 'sectors'],
    queryFn: adminService.getSectors,
  })

  // What opening would do, shown before the admin confirms.
  const previewId = confirming?.open ? confirming.sector.id : null
  const { data: preview } = useQuery({
    queryKey: ['admin', 'sectors', 'preview', previewId],
    queryFn: () => adminService.getSectorOpenPreview(previewId),
    enabled: !!previewId,
  })

  const exportCsv = async (sector) => {
    try {
      const blob = await adminService.getWaitingCompaniesCsv(sector.id)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `waiting-${sector.code}.csv`
      a.click()
      URL.revokeObjectURL(url)
    } catch {
      toast.error(t('admin.sectors.exportError'))
    }
  }

  const mutation = useMutation({
    mutationFn: ({ id, isOpen }) => adminService.setSectorOpen(id, isOpen),
    onSuccess: (_row, { isOpen }) => {
      toast.success(t(isOpen ? 'admin.sectors.opened' : 'admin.sectors.closed'))
      queryClient.invalidateQueries({ queryKey: ['admin', 'sectors'] })
      queryClient.invalidateQueries({ queryKey: ['catalog'] })
      setConfirming(null)
    },
    onError: () => {
      toast.error(t('admin.sectors.error'))
      setConfirming(null)
    },
  })

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-[#06245B] flex items-center gap-2">
          <Layers size={18} /> {t('admin.sectors.title')}
        </h2>
        <p className="text-sm text-[#64748B]">{t('admin.sectors.subtitle')}</p>
      </div>

      {isLoading && <p className="text-sm text-[#64748B]">{t('common.loading')}</p>}
      {isError && <p className="text-sm text-red-600">{t('admin.sectors.loadError')}</p>}

      {data && (
        <div className="overflow-x-auto bg-white rounded-xl border border-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-[#F4F7FB] text-[#64748B] text-xs">
              <tr>
                <th className="text-start p-3">{t('admin.sectors.sector')}</th>
                <th className="text-start p-3">{t('admin.sectors.status')}</th>
                <th className="text-end p-3">{t('admin.sectors.rfqs')}</th>
                <th className="text-end p-3">{t('admin.sectors.buyers')}</th>
                <th className="text-end p-3">{t('admin.sectors.products')}</th>
                <th className="text-end p-3">{t('admin.sectors.waitingBuyers')}</th>
                <th className="text-end p-3">{t('admin.sectors.waitingSuppliers')}</th>
                <th className="text-end p-3">{t('admin.sectors.waitingRfqs')}</th>
                <th className="text-end p-3">{t('admin.sectors.waitingProducts')}</th>
                <th className="p-3" />
              </tr>
            </thead>
            <tbody>
              {data.map((s) => (
                <tr key={s.id} className="border-t border-slate-100">
                  <td className="p-3 font-medium text-[#06245B]">
                    {isAr ? s.nameAr : s.nameEn}
                    {s.lastChange && (
                      <span className="block text-[11px] font-normal text-[#64748B]" data-testid={`last-change-${s.code}`}>
                        {t(s.lastChange.isOpen ? 'admin.sectors.lastOpened' : 'admin.sectors.lastClosed', {
                          who: s.lastChange.byEmail || '—',
                          date: formatDate(s.lastChange.atUtc, language),
                        })}
                      </span>
                    )}
                  </td>
                  <td className="p-3">
                    <span className={`inline-block px-2 py-0.5 rounded-md text-xs font-semibold ${s.isOpen ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                      {t(s.isOpen ? 'admin.sectors.open' : 'admin.sectors.closedState')}
                    </span>
                  </td>
                  <td className="p-3 text-end" dir="ltr">{formatNumber(s.rfqCount)}</td>
                  <td className="p-3 text-end" dir="ltr">{formatNumber(s.distinctBuyers)}</td>
                  <td className="p-3 text-end" dir="ltr">{formatNumber(s.activeProducts)}</td>
                  <td className="p-3 text-end" dir="ltr" data-testid={`waiting-buyers-${s.code}`}>
                    {s.isOpen || !s.waiting ? '—' : `${formatNumber(s.waiting.buyers)} (${formatNumber(s.waiting.buyersConsented)})`}
                  </td>
                  <td className="p-3 text-end" dir="ltr" data-testid={`waiting-suppliers-${s.code}`}>
                    {s.isOpen || !s.waiting ? '—' : `${formatNumber(s.waiting.suppliers)} (${formatNumber(s.waiting.suppliersConsented)})`}
                  </td>
                  <td className="p-3 text-end" dir="ltr" data-testid={`waiting-rfqs-${s.code}`}>
                    {s.isOpen || !s.demand ? '—' : (
                      <>
                        {formatNumber(s.demand.waitingRfqs)}
                        <span className="block text-[11px] text-[#64748B]">
                          ≈ {formatNumber(s.demand.roughValue)}
                          {s.demand.rfqsWithoutBudget > 0 && ` · ${t('admin.sectors.noBudget', { n: formatNumber(s.demand.rfqsWithoutBudget) })}`}
                        </span>
                      </>
                    )}
                  </td>
                  <td className="p-3 text-end" dir="ltr" data-testid={`waiting-products-${s.code}`}>
                    {s.isOpen || !s.demand ? '—' : formatNumber(s.demand.waitingProducts)}
                  </td>
                  <td className="p-3 text-end">
                    {confirming?.sector.id === s.id ? (
                      <span className="inline-flex items-center gap-2">
                        <span className="text-xs text-[#64748B] max-w-[16rem] text-start" data-testid="confirm-text">
                          {t(confirming.open ? 'admin.sectors.confirmOpen' : 'admin.sectors.confirmClose')}
                          {confirming.open && (
                            <span className="block mt-1 font-semibold text-[#06245B]" data-testid="open-preview">
                              {preview
                                ? t('admin.sectors.confirmOpenCount', {
                                    companies: formatNumber(preview.companiesToNotify),
                                    buyers: formatNumber(preview.buyersToNotify),
                                    suppliers: formatNumber(preview.suppliersToNotify),
                                    rfqs: formatNumber(preview.waitingRfqs),
                                    products: formatNumber(preview.waitingProducts),
                                  })
                                : t('admin.sectors.previewLoading')}
                            </span>
                          )}
                        </span>
                        <button
                          type="button"
                          disabled={mutation.isPending || (confirming.open && !preview)}
                          onClick={() => mutation.mutate({ id: s.id, isOpen: confirming.open })}
                          className="px-3 h-8 rounded-lg bg-[#1266D6] text-white text-xs font-semibold disabled:opacity-60"
                        >
                          {t('admin.sectors.confirm')}
                        </button>
                        <button type="button" onClick={() => setConfirming(null)} className="px-3 h-8 rounded-lg border border-slate-200 text-xs">
                          {t('admin.sectors.cancel')}
                        </button>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-2">
                      {!s.isOpen && (
                        <button
                          type="button"
                          onClick={() => exportCsv(s)}
                          title={t('admin.sectors.exportHint')}
                          data-testid={`export-csv-${s.code}`}
                          className="px-2 h-8 rounded-lg border border-slate-200 text-xs text-[#06245B] hover:bg-[#EAF4FF] inline-flex items-center gap-1"
                        >
                          <Download size={14} /> {t('admin.sectors.exportCsv')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setConfirming({ sector: s, open: !s.isOpen })}
                        className="px-3 h-8 rounded-lg border border-slate-200 text-xs font-semibold text-[#06245B] hover:bg-[#EAF4FF]"
                      >
                        {t(s.isOpen ? 'admin.sectors.close' : 'admin.sectors.openAction')}
                      </button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-[#64748B]">{t('admin.sectors.waitingHint')}</p>
      <p className="text-xs text-[#64748B]">{t('admin.sectors.valueHint')}</p>
      <p className="text-xs text-[#64748B]">{t('admin.sectors.note')}</p>
      <ClosedSectorDemand sectors={data || []} />
    </div>
  )
}
