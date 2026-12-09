import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Clock, ShieldAlert, Download } from 'lucide-react'
import { adminDisputeService, dealService } from '../../shared/api/services/dealService'
import { translateErrorCodes } from '../../shared/api/axios'
import { formatDate, disputeStatusVariant } from '../../utils/format'
import Card from '../../components/ui/Card'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import Modal from '../../components/ui/Modal'
import { PageSpinner } from '../../components/ui/Spinner'
import EmptyState from '../../components/ui/EmptyState'
import { useToast } from '../../hooks/useToast'
import { useTranslation } from '../../hooks/useTranslation'

// Numbers match the backend enums (enums travel as numbers).
export const OUTCOMES = [
  { value: 1, key: 'ResumeDeal' },
  { value: 2, key: 'CancelDeal' },
  { value: 3, key: 'ReturnToStatus' },
]
export const RETURN_TARGETS = [
  { value: 30, key: 'Confirmed' },
  { value: 40, key: 'DepositPaid' },
  { value: 50, key: 'Delivered' },
  { value: 60, key: 'Completed' },
]
export const FAVORS = [
  { value: 0, key: 'Neutral' },
  { value: 1, key: 'Opener' },
  { value: 2, key: 'OtherParty' },
]

const isOpen = (status) => status === 'Open' || status === 'UnderReview'

/** Both sides of one dispute (text + evidence), loaded when the admin opens it. */
function BothSides({ dispute }) {
  const { t } = useTranslation()
  const toast = useToast()
  const { data } = useQuery({
    queryKey: ['admin', 'disputes', dispute.id],
    queryFn: () => adminDisputeService.get(dispute.id),
  })
  const download = async (item) => {
    try {
      const blob = await dealService.downloadDisputeEvidence(dispute.dealId, dispute.id, item.id)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = item.fileName
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      toast.error(err?.message)
    }
  }
  const evidence = data?.evidence ?? []
  const byCompany = (id) => evidence.filter((e) => e.uploadedByCompanyId === id)
  const renderFiles = (list) => list.length === 0
    ? <p className="text-xs text-[#64748B]">{t('dispute.evidence.empty')}</p>
    : (
      <ul className="space-y-1">
        {list.map((e) => (
          <li key={e.id} className="text-xs flex flex-wrap items-center gap-2">
            <span dir="ltr" className="break-all">{e.fileName}</span>
            {e.note && <span className="text-[#475569]">{e.note}</span>}
            <Button variant="outline" size="sm" icon={<Download size={12} />} onClick={() => download(e)}>
              {t('dispute.evidence.download')}
            </Button>
          </li>
        ))}
      </ul>
    )

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div className="p-3 rounded-lg bg-[#F4F7FB] space-y-2">
        <h4 className="text-xs font-semibold text-[#06245B]">{t('admin.disputes.sideOpener')}: {dispute.openedByCompanyName}</h4>
        <p className="text-sm text-[#475569] whitespace-pre-wrap break-words">{dispute.description}</p>
        {renderFiles(byCompany(dispute.openedByCompanyId))}
      </div>
      <div className="p-3 rounded-lg bg-[#F4F7FB] space-y-2">
        <h4 className="text-xs font-semibold text-[#06245B]">{t('admin.disputes.sideOther')}</h4>
        <p className="text-sm text-[#475569] whitespace-pre-wrap break-words">
          {data?.responseNote || t('dispute.noReplyYet')}
        </p>
        {renderFiles(evidence.filter((e) => e.uploadedByCompanyId !== dispute.openedByCompanyId))}
      </div>
    </div>
  )
}

export default function AdminDisputesPage() {
  const { t, language, isRtl } = useTranslation()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [selected, setSelected] = useState(null)
  const [action, setAction] = useState(1)
  const [target, setTarget] = useState(30)
  const [favor, setFavor] = useState(0)
  const [notes, setNotes] = useState('')

  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'disputes'],
    queryFn: () => adminDisputeService.getAll(),
  })

  const resolveMutation = useMutation({
    mutationFn: () => adminDisputeService.resolve(selected.id, action, notes.trim(), { targetStatus: target, favor }),
    onSuccess: () => {
      toast.success(t('admin.disputes.resolved'))
      setSelected(null)
      setNotes('')
      setAction(1)
      setFavor(0)
      queryClient.invalidateQueries({ queryKey: ['admin', 'disputes'] })
    },
    onError: (err) => toast.error(translateErrorCodes(err?.problem, language) || err?.message || t('order.toast.actionFailed')),
  })

  if (isLoading) return <PageSpinner />
  if (error) return <div className="text-center py-12 text-[#EF4444]">{t('admin.disputes.loadFailed')}</div>

  const disputes = data?.items ?? []

  return (
    <div className="space-y-6" dir={isRtl ? 'rtl' : 'ltr'}>
      <div>
        <h2 className="text-lg font-bold text-[#06245B]">{t('admin.disputes.title')}</h2>
        <p className="text-xs text-[#64748B]">{t('admin.disputes.subtitle')}</p>
      </div>

      {disputes.length === 0 ? (
        <EmptyState icon={AlertTriangle} title={t('admin.disputes.empty')} description="" />
      ) : (
        <div className="space-y-4">
          {disputes.map((d) => (
            <Card key={d.id}>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs text-[#64748B]" dir="ltr">{d.dealNumber}</span>
                    <Badge variant={disputeStatusVariant(d.status)} dot>{t(`dispute.status.${d.status}`)}</Badge>
                  </div>
                  <h3 className="font-semibold text-base text-[#06245B] mt-1">{t(`dispute.category.${d.category}`)}</h3>
                  <p className="text-sm text-[#475569] mt-1 max-w-xl leading-relaxed">{d.description}</p>
                  <div className="flex items-center gap-4 text-xs text-[#64748B] mt-3">
                    <span className="flex items-center gap-1">
                      <Clock size={12} />
                      {t('admin.disputes.opened')} <span dir="ltr">{formatDate(d.openedAtUtc)}</span>
                    </span>
                    <span>{t('dispute.openedBy')}: {d.openedByCompanyName}</span>
                  </div>
                  {d.resolutionAction && (
                    <p className="text-xs text-emerald-700 mt-2">
                      {t('dispute.resolution')}: {t(`dispute.outcome.${d.resolutionAction}`)}
                      {d.resolutionNotes ? ` — ${d.resolutionNotes}` : ''}
                    </p>
                  )}
                </div>

                {isOpen(d.status) && (
                  <Button variant="outline" size="sm" icon={<ShieldAlert size={14} />} onClick={() => setSelected(d)}>
                    {t('admin.disputes.resolve')}
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={!!selected} onClose={() => setSelected(null)} title={t('admin.disputes.resolve')} size="2xl">
        {selected && (
          <div className="space-y-4 mb-6" dir={isRtl ? 'rtl' : 'ltr'}>
            <BothSides dispute={selected} />

            <fieldset className="space-y-2">
              <legend className="sr-only">{t('dispute.resolution')}</legend>
              {OUTCOMES.map((o) => (
                <label key={o.value} className="flex items-start gap-3 p-3 rounded-xl border border-[#E2E8F0] cursor-pointer hover:bg-[#F8FAFC]">
                  <input type="radio" name="resolveAction" value={o.value} checked={action === o.value}
                    onChange={() => setAction(o.value)} className="mt-1 accent-[#06245B]" />
                  <div>
                    <span className="font-semibold text-sm text-[#06245B] block">{t(`dispute.outcome.${o.key}`)}</span>
                    <span className="text-xs text-[#64748B]">{t(`dispute.outcome.${o.key}.help`)}</span>
                  </div>
                </label>
              ))}
            </fieldset>

            {action === 3 && (
              <div>
                <label htmlFor="dispute-target" className="text-xs font-semibold text-[#475569] block mb-1">{t('dispute.target')}</label>
                <select id="dispute-target" value={target} onChange={(e) => setTarget(Number(e.target.value))}
                  className="w-full p-2 rounded-lg border border-[#E2E8F0] text-sm">
                  {RETURN_TARGETS.map((s) => <option key={s.value} value={s.value}>{t(`orderStatus.${s.key}`)}</option>)}
                </select>
              </div>
            )}

            <div>
              <label htmlFor="dispute-favor" className="text-xs font-semibold text-[#475569] block mb-1">{t('dispute.favor')}</label>
              <select id="dispute-favor" value={favor} onChange={(e) => setFavor(Number(e.target.value))}
                className="w-full p-2 rounded-lg border border-[#E2E8F0] text-sm">
                {FAVORS.map((f) => <option key={f.value} value={f.value}>{t(`dispute.favor.${f.key}`)}</option>)}
              </select>
              <p className="text-xs text-[#64748B] mt-1">{t('dispute.noRating')}</p>
            </div>

            <div>
              <label htmlFor="dispute-notes" className="text-xs font-semibold text-[#475569] block mb-1">{t('dispute.notes')} *</label>
              <textarea id="dispute-notes" rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)}
                placeholder={t('dispute.notes.placeholder')}
                className="w-full p-3 rounded-lg border border-[#E2E8F0] text-sm focus:outline-none focus:ring-2 focus:ring-[#00D9F5]" />
            </div>
          </div>
        )}

        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={() => setSelected(null)} disabled={resolveMutation.isPending}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" disabled={notes.trim().length < 5} loading={resolveMutation.isPending}
            onClick={() => resolveMutation.mutate()}>
            {t('dispute.confirmResolution')}
          </Button>
        </div>
      </Modal>
    </div>
  )
}
