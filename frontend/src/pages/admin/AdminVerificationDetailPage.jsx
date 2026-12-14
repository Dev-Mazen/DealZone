import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  Check,
  X,
  AlertTriangle,
  Download,
  FileText,
  Building2,
  Calendar,
  History,
  ShieldCheck,
} from 'lucide-react'
import { adminService } from '../../shared/api/services/adminService'
import { formatDate } from '../../utils/format'
import { useTranslation } from '../../hooks/useTranslation'
import { useEnumLabel } from '../../hooks/useLabels'
import Card, { CardHeader } from '../../components/ui/Card'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import Modal from '../../components/ui/Modal'
import { PageSpinner } from '../../components/ui/Spinner'
import { useToast } from '../../hooks/useToast'
import FieldVisitPanel from '../../components/verification/FieldVisitPanel'
import VerificationLevelBadge from '../../components/verification/VerificationLevelBadge'

const statusVariants = {
  Pending: 'warning',
  UnderReview: 'info',
  Approved: 'success',
  Rejected: 'error',
  ChangesRequired: 'warning',
}

export default function AdminVerificationDetailPage() {
  const label = useEnumLabel()
  const { companyId } = useParams()
  const navigate = useNavigate()
  const { language, t } = useTranslation()
  const isAr = language === 'ar'
  const toast = useToast()
  const queryClient = useQueryClient()

  const [modalAction, setModalAction] = useState(null) // 'approve' | 'reject' | 'changes'
  const [modalTrack, setModalTrack] = useState(null) // 'Documents' | 'FieldVisit'
  const [reason, setReason] = useState('')
  const [downloadingDocId, setDownloadingDocId] = useState(null)

  const {
    data: detail,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ['admin', 'verification', companyId],
    queryFn: () => adminService.getCompanyVerificationDetail(companyId),
    enabled: !!companyId,
  })

  const approveMutation = useMutation({
    mutationFn: () => adminService.approveCompany(companyId),
    onSuccess: () => {
      toast.success(t('adminVerificationDetail.companyApprovedSuccessfully'))
      queryClient.invalidateQueries({ queryKey: ['admin', 'verification'] })
      navigate('/admin/verification')
    },
    onError: (err) =>
      toast.error(
        err?.problem?.detail ||
          err?.message ||
          (t('adminVerificationDetail.failedToApproveCompany')),
      ),
  })

  const rejectMutation = useMutation({
    mutationFn: (r) => adminService.rejectCompany(companyId, r, modalTrack),
    onSuccess: () => {
      toast.success(t('adminVerificationDetail.companyVerificationRejected'))
      queryClient.invalidateQueries({ queryKey: ['admin', 'verification'] })
      navigate('/admin/verification')
    },
    onError: (err) =>
      toast.error(
        err?.problem?.detail ||
          err?.message ||
          (t('adminVerificationDetail.failedToRejectCompany')),
      ),
  })

  const requestChangesMutation = useMutation({
    mutationFn: (r) => adminService.requestCompanyChanges(companyId, r, modalTrack),
    onSuccess: () => {
      toast.success(t('adminVerificationDetail.changesRequestedFromCompany'))
      queryClient.invalidateQueries({ queryKey: ['admin', 'verification'] })
      navigate('/admin/verification')
    },
    onError: (err) =>
      toast.error(
        err?.problem?.detail ||
          err?.message ||
          (t('adminVerificationDetail.failedToRequestChanges')),
      ),
  })

  const handleDownload = async (docId, fileName) => {
    setDownloadingDocId(docId)
    try {
      const blob = await adminService.downloadDocument(companyId, docId)
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = fileName || 'document'
      document.body.appendChild(a)
      a.click()
      window.URL.revokeObjectURL(url)
      document.body.removeChild(a)
    } catch {
      toast.error(t('adminVerificationDetail.failedToDownloadDocument'))
    } finally {
      setDownloadingDocId(null)
    }
  }

  if (isLoading) return <PageSpinner />

  if (error || !detail) {
    return (
      <div className="text-center py-12">
        <p className="text-[#EF4444] mb-4 font-semibold">
          {error?.problem?.detail ||
            (t('adminVerificationDetail.companyVerificationDetailsNot'))}
        </p>
        <Button variant="outline" onClick={() => navigate('/admin/verification')}>
          {t('adminVerificationDetail.backToQueue')}
        </Button>
      </div>
    )
  }

  const isMutating =
    approveMutation.isPending || rejectMutation.isPending || requestChangesMutation.isPending

  // The two methods are shown and decided independently; only the selected ones appear.
  const method = detail.verificationMethod && detail.verificationMethod !== 'None' ? detail.verificationMethod : (detail.verificationRoute === 'FieldVisit' ? 'FieldVisit' : 'Documents')
  const hasDocs = method === 'Documents' || method === 'Both'
  const hasVisit = method === 'FieldVisit' || method === 'Both'
  const docsStatus = detail.documentsStatus || detail.verificationStatus
  const visitStatus = detail.fieldVisitStatus || detail.verificationStatus
  const hasMissingFiles = (detail.documents || []).some((d) => d.fileMissing)
  const needsBaseDocs = (detail.missingBaseDocuments || []).length > 0
  const canDecideDocs = hasDocs && docsStatus === 'UnderReview'
  const canDecideVisit = hasVisit && visitStatus === 'UnderReview'
  const openModal = (action, track) => {
    setReason('')
    setModalTrack(track)
    setModalAction(action)
  }
  const decisionButtons = (track, canApprove) => (
    <div className="flex items-center gap-2 flex-wrap">
      <Button variant="danger" size="sm" icon={<X size={15} />} onClick={() => openModal('reject', track)}>
        {t('adminVerificationDetail.reject')}
      </Button>
      <Button variant="outline" size="sm" icon={<AlertTriangle size={15} />} onClick={() => openModal('changes', track)}>
        {t('adminVerificationDetail.requestChanges2')}
      </Button>
      {canApprove && (
        <Button
          variant="primary"
          size="sm"
          icon={<Check size={15} />}
          onClick={() => openModal('approve', track)}
          disabled={hasMissingFiles || needsBaseDocs}
          title={hasMissingFiles ? t('admin.approveBlockedMissingFile') : needsBaseDocs ? t('verification.fieldVisitRequired') : undefined}
        >
          {t('adminVerificationDetail.approveCompany2')}
        </Button>
      )}
    </div>
  )

  return (
    <div className="space-y-6 max-w-4xl mx-auto animate-fade-in pb-12">
      {/* Top action header */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <button
          onClick={() => navigate('/admin/verification')}
          className="flex items-center gap-2 text-sm text-[#64748B] hover:text-[#06245B] transition-colors"
        >
          <ArrowLeft size={16} />
          {t('adminVerificationDetail.backToVerificationQueue')}
        </button>
      </div>

      {hasMissingFiles && (
        <div role="alert" className="flex items-start gap-3 p-4 rounded-xl border border-red-200 bg-red-50 text-red-800 text-sm">
          <AlertTriangle size={18} className="shrink-0 mt-0.5" />
          <p>{t('admin.fileMissingWarning')}</p>
        </div>
      )}

      {/* Company identity card */}
      <Card>
        <div className="flex items-start justify-between gap-4 mb-4 flex-wrap">
          <div className="flex items-start gap-3">
            <div className="w-12 h-12 rounded-xl bg-[#EAF4FF] flex items-center justify-center shrink-0">
              <Building2 size={24} className="text-[#1266D6]" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#06245B]">
                {detail.tradeName || detail.legalName}
              </h1>
              <p className="text-[#64748B] text-sm mt-0.5">
                {t('adminVerificationDetail.registeredLegalName')}
                <span className="font-semibold text-[#1E293B]">{detail.legalName}</span>
              </p>
            </div>
          </div>
          <Badge variant={statusVariants[detail.verificationStatus] ?? 'gray'} dot size="lg">
            {label('verification.status', detail.verificationStatus)}
          </Badge>
        </div>

        {detail.rejectionReason && (
          <div className="p-3.5 rounded-xl bg-[#FEE2E2] border border-[#EF4444]/20 text-sm text-[#EF4444] mt-3">
            <span className="font-semibold">{t('adminVerificationDetail.previousReason')}</span>
            {detail.rejectionReason}
          </div>
        )}
        {/* The method(s) the company chose, each with its own status. */}
        <div data-testid="verification-route" className="mt-3 flex items-center gap-2 flex-wrap text-sm">
          <Badge variant="info">{t(`verification.method.${method}`)}</Badge>
          {hasDocs && (
            <Badge variant={statusVariants[docsStatus] ?? 'gray'} size="sm">
              {t('verification.track.Documents')}: {label('verification.status', docsStatus)}
            </Badge>
          )}
          {hasVisit && (
            <Badge variant={statusVariants[visitStatus] ?? 'gray'} size="sm">
              {t('verification.track.FieldVisit')}: {label('verification.status', visitStatus)}
            </Badge>
          )}
        </div>
        {detail.verificationStatus === 'Approved' && detail.verificationLevel && detail.verificationLevel !== 'None' && (
          <div className="mt-3">
            <VerificationLevelBadge level={detail.verificationLevel} showDetail />
          </div>
        )}
      </Card>

      {/* Level 2: field visit for suppliers (no commercial register needed) */}
      {hasVisit && (
        <div className="space-y-3" data-testid="field-visit-section">
          {canDecideVisit && <div className="flex justify-end">{decisionButtons('FieldVisit', false)}</div>}
          <FieldVisitPanel companyId={companyId} profileYears={detail.yearsActive} />
        </div>
      )}

      {/* Uploaded Verification Documents */}
      {hasDocs && (
      <Card data-testid="documents-section">
        <CardHeader
          title={
            t('adminVerificationDetail.uploadedVerificationDocumentsCount', { count: detail.documents?.length || 0 })
          }
          subtitle={
            t('adminVerificationDetail.reviewSubmittedCommercialRegister')
          }
          action={canDecideDocs ? decisionButtons('Documents', true) : undefined}
        />

        {!detail.documents || detail.documents.length === 0 ? (
          <p className="text-sm text-[#94A3B8] py-8 text-center">
            {t('adminVerificationDetail.noDocumentsUploaded')}
          </p>
        ) : (
          <div className="space-y-3">
            {detail.documents.map((doc) => {
              const typeLabel = ['CommercialRegister', 'TaxCard', 'IndustrialRegister', 'QualityCertificate', 'Other'].includes(doc.documentType)
                ? t(`verification.docType.${doc.documentType}`)
                : doc.documentType
              const sizeKb = doc.fileSizeBytes
                ? (doc.fileSizeBytes / 1024).toFixed(1) + ' KB'
                : ''

              return (
                <div
                  key={doc.id}
                  className="flex items-center justify-between p-4 bg-[#F4F7FB] rounded-xl border border-[rgba(6,36,91,0.06)] flex-wrap gap-3"
                >
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-lg bg-[#EAF4FF] text-[#1266D6] shrink-0">
                      <FileText size={20} />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[#06245B]">
                        {typeLabel}
                      </p>
                      <p className="text-xs text-[#64748B] mt-0.5">
                        {doc.fileName} {sizeKb && `· ${sizeKb}`} · {formatDate(doc.uploadedAtUtc)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {doc.fileMissing && (
                      <Badge variant="error" size="sm">
                        {t('admin.fileMissing')}
                      </Badge>
                    )}
                    <Badge variant={statusVariants[doc.status] ?? 'gray'} size="sm">
                      {label('docStatus', doc.status)}
                    </Badge>
                    <Button
                      variant="outline"
                      size="sm"
                      icon={<Download size={14} />}
                      loading={downloadingDocId === doc.id}
                      onClick={() => handleDownload(doc.id, doc.fileName)}
                      disabled={doc.fileMissing}
                    >
                      {t('dispute.evidence.download')}
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Card>
      )}

      {/* Decision History */}
      {detail.decisionHistory && detail.decisionHistory.length > 0 && (
        <Card>
          <CardHeader
            title={t('adminVerificationDetail.decisionReviewHistory')}
            subtitle={t('adminVerificationDetail.historicalAdministrativeAuditTrail')}
          />
          <div className="space-y-3">
            {detail.decisionHistory.map((item) => (
              <div
                key={item.id}
                className="p-3.5 bg-slate-50 rounded-xl border border-slate-100 flex items-start justify-between gap-4 flex-wrap"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <Badge variant={statusVariants[item.decision] ?? 'gray'} size="sm">
                      {item.decision}
                    </Badge>
                    {item.level && item.level !== 'None' && <VerificationLevelBadge level={item.level} />}
                    <Avatar userId={item.reviewedByUserId} src={item.reviewedByAvatarUrl} name={item.reviewedByUserEmail} size="xs" />
                    <span className="text-xs text-[#64748B] break-all">{item.reviewedByUserEmail}</span>
                  </div>
                  {item.reason && (
                    <p className="text-sm text-[#1E293B] mt-2 font-medium">
                      {t('adminVerificationDetail.reason')}
                      {item.reason}
                    </p>
                  )}
                </div>
                <span className="text-xs text-slate-400">
                  {formatDate(item.decidedAtUtc)}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Approve Modal */}
      <Modal
        open={modalAction === 'approve'}
        onClose={() => setModalAction(null)}
        title={t('adminVerificationDetail.approveCompany')}
      >
        <p className="text-sm text-[#475569] mb-6 leading-relaxed">
          {t('adminVerificationDetail.areYouSureYou', { legalName: detail.legalName })}
        </p>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={() => setModalAction(null)} disabled={isMutating}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="primary"
            loading={approveMutation.isPending}
            onClick={() => approveMutation.mutate()}
          >
            {t('adminVerificationDetail.confirmApproval')}
          </Button>
        </div>
      </Modal>

      {/* Reject Modal */}
      <Modal
        open={modalAction === 'reject'}
        onClose={() => setModalAction(null)}
        title={t('adminVerificationDetail.rejectCompanyVerification')}
      >
        <div className="space-y-4 mb-6">
          <p className="text-sm text-[#475569]">
            {t('adminVerificationDetail.pleaseEnterAMandatory')}
          </p>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            placeholder={
              t('adminVerificationDetail.reasonForRejection')
            }
            className="w-full p-3 rounded-lg border border-[#E2E8F0] text-sm text-[#1E293B] focus:outline-none focus:ring-2 focus:ring-[#00D9F5]"
          />
        </div>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={() => setModalAction(null)} disabled={isMutating}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="danger"
            disabled={!reason.trim()}
            loading={rejectMutation.isPending}
            onClick={() => rejectMutation.mutate(reason.trim())}
          >
            {t('myOffers.confirmRejection')}
          </Button>
        </div>
      </Modal>

      {/* Request Changes Modal */}
      <Modal
        open={modalAction === 'changes'}
        onClose={() => setModalAction(null)}
        title={t('adminVerificationDetail.requestChanges')}
      >
        <div className="space-y-4 mb-6">
          <p className="text-sm text-[#475569]">
            {t('adminVerificationDetail.describeWhatChangesOr')}
          </p>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            placeholder={
              t('adminVerificationDetail.eGPleaseUpload')
            }
            className="w-full p-3 rounded-lg border border-[#E2E8F0] text-sm text-[#1E293B] focus:outline-none focus:ring-2 focus:ring-[#00D9F5]"
          />
        </div>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={() => setModalAction(null)} disabled={isMutating}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="primary"
            disabled={!reason.trim()}
            loading={requestChangesMutation.isPending}
            onClick={() => requestChangesMutation.mutate(reason.trim())}
          >
            {t('adminVerificationDetail.submitRequest')}
          </Button>
        </div>
      </Modal>
    </div>
  )
}
import Avatar from '../../components/ui/Avatar'
