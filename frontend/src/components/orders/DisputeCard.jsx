import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Download, Upload, Send } from 'lucide-react'
import { dealService } from '../../shared/api/services/dealService'
import { translateErrorCodes } from '../../shared/api/axios'
import { useTranslation } from '../../hooks/useTranslation'
import { useToast } from '../../hooks/useToast'
import { formatDate } from '../../utils/format'
import Badge from '../ui/Badge'
import Button from '../ui/Button'
import { disputeStatusVariant } from '../../utils/format'
import DemoFillButton from '../common/DemoAutofill'

const ACCEPT = 'image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf'
const ALLOWED_EXT = /\.(jpe?g|png|pdf)$/i
const MAX_BYTES = 5 * 1024 * 1024
const REPLY_MIN = 10

/** One dispute on the order page: both sides' text, the evidence of both, and the reply / upload forms. */
export default function DisputeCard({ dealId, dispute }) {
  const { t, language, isRtl } = useTranslation()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [reply, setReply] = useState('')
  const [evidence, setEvidence] = useState({ note: '', file: null })
  const [formError, setFormError] = useState(null)

  const detailQuery = useQuery({
    queryKey: ['deals', dealId, 'disputes', dispute.id],
    queryFn: () => dealService.getDispute(dealId, dispute.id),
  })
  const d = detailQuery.data

  const errorText = (err) => translateErrorCodes(err?.problem, language) || err?.message || t('order.toast.actionFailed')
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['deals', dealId] })

  const replyMutation = useMutation({
    mutationFn: () => dealService.respondToDispute(dealId, dispute.id, reply.trim()),
    onSuccess: async () => {
      setReply('')
      toast.success(t('dispute.toast.replied'))
      await refresh()
    },
    onError: (err) => toast.error(errorText(err)),
  })

  const evidenceMutation = useMutation({
    mutationFn: () => dealService.addDisputeEvidence(dealId, dispute.id, { note: evidence.note.trim(), file: evidence.file }),
    onSuccess: async () => {
      setEvidence({ note: '', file: null })
      toast.success(t('dispute.toast.evidenceAdded'))
      await refresh()
    },
    onError: (err) => toast.error(errorText(err)),
  })

  const submitEvidence = (e) => {
    e.preventDefault()
    setFormError(null)
    const file = evidence.file
    if (!file) return setFormError(t('dispute.evidenceEmpty'))
    if (!ALLOWED_EXT.test(file.name)) return setFormError(t('receipt.fileType'))
    if (file.size > MAX_BYTES) return setFormError(t('receipt.fileTooLarge'))
    evidenceMutation.mutate()
  }

  const download = async (item) => {
    try {
      const blob = await dealService.downloadDisputeEvidence(dealId, dispute.id, item.id)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = item.fileName
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      toast.error(errorText(err))
    }
  }

  const status = d?.status ?? dispute.status
  const items = d?.evidence ?? []

  return (
    <div className="p-4 bg-red-50 rounded-xl border border-red-100 space-y-3" dir={isRtl ? 'rtl' : 'ltr'}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="font-medium text-sm text-[#06245B]">
          {t(`dispute.category.${dispute.category}`) || t('dispute.title')}
        </span>
        <Badge variant={disputeStatusVariant(status)}>{t(`dispute.status.${status}`)}</Badge>
      </div>

      <p className="text-sm text-[#475569] whitespace-pre-wrap break-words">{dispute.description || '—'}</p>
      <p className="text-xs text-[#64748B]">
        {t('dispute.openedBy')}: {dispute.openedByCompanyName || '—'}
        {' · '}
        <span dir="ltr">{dispute.openedAtUtc ? formatDate(dispute.openedAtUtc) : '—'}</span>
      </p>

      <section aria-label={t('dispute.theirReply')} className="p-3 rounded-lg bg-white border border-[#E2E8F0] text-sm">
        <h4 className="text-xs font-semibold text-[#64748B] mb-1">{t('dispute.theirReply')}</h4>
        {d?.responseNote
          ? <p className="whitespace-pre-wrap break-words text-[#475569]">{d.responseNote}</p>
          : <p className="text-[#64748B]">{t('dispute.noReplyYet')}</p>}
      </section>

      <section aria-label={t('dispute.evidence.title')}>
        <h4 className="text-xs font-semibold text-[#64748B] mb-1">{t('dispute.evidence.title')}</h4>
        {items.length === 0 ? (
          <p className="text-sm text-[#64748B]">{t('dispute.evidence.empty')}</p>
        ) : (
          <ul className="space-y-2">
            {items.map((item) => (
              <li key={item.id} className="p-2 rounded-lg bg-white border border-[#E2E8F0] text-sm flex flex-wrap items-center gap-2">
                <Badge variant={item.isMine ? 'navy' : 'gray'}>
                  {t(item.isMine ? 'dispute.evidence.mine' : 'dispute.evidence.theirs')}
                </Badge>
                <span className="break-all" dir="ltr">{item.fileName}</span>
                {item.note && <span className="text-xs text-[#475569] break-words">{item.note}</span>}
                <Button variant="outline" size="sm" icon={<Download size={14} />} onClick={() => download(item)}>
                  {t('dispute.evidence.download')}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {d?.canRespond && (
        <form
          onSubmit={(e) => { e.preventDefault(); replyMutation.mutate() }}
          className="space-y-2"
        >
          <DemoFillButton />
          <label className="text-xs font-semibold text-[#475569] block" htmlFor={`reply-${dispute.id}`}>{t('dispute.reply.title')}</label>
          <textarea
            id={`reply-${dispute.id}`}
            rows={3}
            maxLength={2000}
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            placeholder={t('dispute.reply.placeholder')}
            className="w-full p-3 rounded-lg border border-[#E2E8F0] text-sm focus:outline-none focus:ring-2 focus:ring-[#00D9F5]"
          />
          <Button type="submit" size="sm" icon={<Send size={14} />} loading={replyMutation.isPending}
            disabled={reply.trim().length < REPLY_MIN}>
            {t('dispute.reply.submit')}
          </Button>
        </form>
      )}

      {d?.canAddEvidence && (
        <form onSubmit={submitEvidence} className="space-y-2">
          <DemoFillButton />
          <label className="text-xs font-semibold text-[#475569] block" htmlFor={`ev-file-${dispute.id}`}>{t('dispute.evidence.file')}</label>
          <input
            id={`ev-file-${dispute.id}`}
            type="file"
            accept={ACCEPT}
            onChange={(e) => setEvidence((s) => ({ ...s, file: e.target.files?.[0] ?? null }))}
            className="block w-full text-sm"
          />
          <label className="text-xs font-semibold text-[#475569] block" htmlFor={`ev-note-${dispute.id}`}>{t('dispute.evidence.note')}</label>
          <input
            id={`ev-note-${dispute.id}`}
            type="text"
            maxLength={1000}
            value={evidence.note}
            onChange={(e) => setEvidence((s) => ({ ...s, note: e.target.value }))}
            className="w-full p-2 rounded-lg border border-[#E2E8F0] text-sm"
          />
          {formError && <p role="alert" className="text-xs text-red-700">{formError}</p>}
          <Button type="submit" variant="outline" size="sm" icon={<Upload size={14} />} loading={evidenceMutation.isPending}>
            {t('dispute.evidence.upload')}
          </Button>
        </form>
      )}

      {dispute.resolutionNotes && (
        <p className="text-sm text-emerald-700 font-medium">
          {t('dispute.resolution')}
          {dispute.resolutionAction ? ` (${t(`dispute.outcome.${dispute.resolutionAction}`)})` : ''}: {dispute.resolutionNotes}
        </p>
      )}
    </div>
  )
}
