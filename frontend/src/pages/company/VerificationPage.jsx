import { useState, useEffect } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Upload, FileText, Trash2, CheckCircle, AlertTriangle, Clock, MapPin, Layers } from 'lucide-react'
import { companyService } from '../../shared/api/services/companyService'
import { useAuthStore } from '../../store/authStore'
import { useToast } from '../../hooks/useToast'
import { useTranslation } from '../../hooks/useTranslation'
import { formatFileSize, formatDateTime, verificationStatusVariant } from '../../utils/format'
import Card, { CardHeader } from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import { usePermissions } from '../../hooks/usePermissions'
import { PageSpinner } from '../../components/ui/Spinner'
import DemoFillButton from '../../components/common/DemoAutofill'

const docTypes = [
  // P2 A-11: both base documents are optional; together they give the documents route (level 1).
  { value: 1, typeKey: 'CommercialRegister', labelKey: 'verification.docType.CommercialRegister', base: true },
  { value: 2, typeKey: 'TaxCard', labelKey: 'verification.docType.TaxCard', base: true },
  { value: 3, typeKey: 'IndustrialRegister', labelKey: 'verification.docType.IndustrialRegister' },
  { value: 4, typeKey: 'QualityCertificate', labelKey: 'verification.docType.QualityCertificate' },
  { value: 5, typeKey: 'Other', labelKey: 'verification.docType.Other' },
]

export default function VerificationPage() {
  const user = useAuthStore((s) => s.user)
  const { t, language } = useTranslation()
  const isAr = language === 'ar'
  const toast = useToast()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [uploadingDocType, setUploadingDocType] = useState(null)
  const [chosenMethod, setChosenMethod] = useState(null)
  const { hasCompany, isSystemAdmin } = usePermissions()
  const profileComplete = !!user?.company && user.company.isProfileComplete !== false

  // Verification opens only after the company's basic information is complete (the API enforces it too).
  const { data: status, isLoading, error: statusError } = useQuery({
    queryKey: ['company', 'verification'],
    queryFn: () => companyService.getVerificationStatus(),
    enabled: hasCompany && profileComplete && !isSystemAdmin,
    retry: false,
  })
  const uploadedTypes = (status?.documents || []).map((d) => d.documentType)
  const missingBase = status?.missingBaseDocuments
    ?? ['CommercialRegister', 'TaxCard'].filter((x) => !uploadedTypes.includes(x))
  // The API decides the route; the fallback mirrors VerificationRules.RouteFor.
  const storedMethod = status?.verificationMethod && status.verificationMethod !== 'None' ? status.verificationMethod : null
  const method = chosenMethod || storedMethod || (missingBase.length > 0 ? 'FieldVisit' : 'Documents')
  const showDocs = method === 'Documents' || method === 'Both'
  // Documents stay visible until the company explicitly picks a field visit only.
  const showDocList = (chosenMethod || storedMethod) !== 'FieldVisit'
  const showVisit = method === 'FieldVisit' || method === 'Both'
  const routeIsFieldVisit = method === 'FieldVisit'
  const level = status?.verificationLevel || 'None'

  const submitMutation = useMutation({
    mutationFn: (m) => companyService.submitForReview(m || method),
    onSuccess: (_d, variables) => {
      toast.success(t(`verification.submitted.${variables || method}`))
      queryClient.invalidateQueries({ queryKey: ['company', 'verification'] })
    },
    onError: (err) => {
      toast.error(err?.problem?.detail || (t('verification.failedToSubmit')))
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (docId) => companyService.deleteVerificationDocument(docId),
    onSuccess: () => {
      toast.success(t('verification.documentDeleted'))
      queryClient.invalidateQueries({ queryKey: ['company', 'verification'] })
    },
    onError: (err) => {
      toast.error(err?.problem?.detail || (t('verification.failedToDeleteDocument')))
    },
  })

  const needsProfile = !isSystemAdmin && (!hasCompany || !profileComplete || statusError?.problem?.code === 'company.profileRequired')
  useEffect(() => {
    if (needsProfile) toast.error(t('verification.profileRequired'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsProfile])

  if (user?.isSystemAdmin) {
    return <Navigate to="/admin/verification" replace />
  }
  // No company yet, or its basic information is incomplete: finish that first.
  if (!hasCompany) return <Navigate to="/onboarding/company" replace />
  if (needsProfile) return <Navigate to="/settings/company" replace />

  const handleUpload = async (docType, file) => {
    setUploadingDocType(docType)
    try {
      await companyService.uploadVerificationDocument(docType, file)
      toast.success(t('verification.documentUploadedSuccessfully'))
      queryClient.invalidateQueries({ queryKey: ['company', 'verification'] })
    } catch (err) {
      toast.error(err?.problem?.detail || (t('verification.uploadFailed')))
    } finally {
      setUploadingDocType(null)
    }
  }

  if (isLoading) return <PageSpinner />

  const companyStatus = status?.companyVerificationStatus || 'Pending'

  const canUploadOrEdit =
    companyStatus === 'Pending' ||
    companyStatus === 'ChangesRequired'

  // A supplier can add a missing base document under review, or after a field-visit approval.
  const canAddMissingBase = (companyStatus === 'UnderReview' || (companyStatus === 'Approved' && level === 'FieldVerified'))

  return (
    <div data-demo-scope className="max-w-3xl mx-auto space-y-6">
      <DemoFillButton />
      <Card>
        <CardHeader
          title={t('verification.companyVerificationLegalDocuments')}
          subtitle={
            t('verification.trackSubmittedDocumentsFor')
          }
          action={
            <Badge variant={verificationStatusVariant(companyStatus)} dot>
              {t(`verification.status.${companyStatus}`)}
            </Badge>
          }
        />

        {/* Status Banners */}
        {companyStatus === 'Approved' && (
          <div className="mb-6 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-start gap-3">
            <CheckCircle size={20} className="text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <h4 className="font-bold text-sm mb-1">
                {t('verification.yourCompanyIsVerified')}
              </h4>
              <p className="text-xs text-emerald-700 leading-relaxed">
                {/* P2 A-11: state only what was actually checked. */}
                {t(level === 'Documents' ? 'verification.approved.Documents'
                  : level === 'FieldVerified' ? 'verification.approved.FieldVerified'
                  : 'verification.approved.generic')}
              </p>
            </div>
          </div>
        )}

        {companyStatus === 'UnderReview' && (
          <div className="mb-6 p-4 rounded-2xl bg-blue-50 border border-blue-200 text-blue-900 flex items-start gap-3">
            <Clock size={20} className="text-[#1266D6] shrink-0 mt-0.5" />
            <div>
              <h4 className="font-bold text-sm mb-1">
                {t('verification.documentsUnderReview')}
              </h4>
              <p className="text-xs text-blue-700 leading-relaxed">
                {t('verification.dealzoneComplianceOfficersAre')}
              </p>
            </div>
          </div>
        )}

        {companyStatus === 'ChangesRequired' && (
          <div className="mb-6 p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-3">
            <AlertTriangle size={20} className="text-amber-600 shrink-0 mt-0.5" />
            <div>
              <h4 className="font-bold text-sm mb-1">
                {t('verification.modificationsRequested')}
              </h4>
              <p className="text-xs text-amber-800 leading-relaxed">
                {t('verification.pleaseCheckTheNotes')}
              </p>
            </div>
          </div>
        )}

        {companyStatus === 'Rejected' && (
          <div className="mb-6 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 flex items-start gap-3">
            <AlertTriangle size={20} className="text-rose-600 shrink-0 mt-0.5" />
            <div>
              <h4 className="font-bold text-sm mb-1">
                {t('verification.verificationRequestRejected')}
              </h4>
              <p className="text-xs text-rose-700 leading-relaxed">
                {t('verification.yourCompanyVerificationRequest')}
              </p>
            </div>
          </div>
        )}

        {showVisit && companyStatus !== 'Approved' && companyStatus !== 'Rejected' && (
          <div data-testid="field-visit-notice" className="mb-6 p-4 rounded-2xl bg-[#EAF4FF] border border-[#1266D6]/30 text-[#06245B] flex items-start gap-3">
            <Clock size={20} className="text-[#1266D6] shrink-0 mt-0.5" />
            <div>
              <h4 className="font-bold text-sm mb-1">{t('verification.fieldVisitNotice.title')}</h4>
              <p className="text-xs leading-relaxed">{t('verification.fieldVisitNotice.body')}</p>
            </div>
          </div>
        )}

        {/* Method chooser: documents, a field visit, or both */}
        {canUploadOrEdit && (
          <div className="mb-6" data-testid="method-chooser">
            <h4 className="font-bold text-sm text-[#06245B] mb-2">{t('verification.method.title')}</h4>
            <div className="grid sm:grid-cols-3 gap-3">
              {[
                { id: 'Documents', icon: FileText },
                { id: 'FieldVisit', icon: MapPin },
                { id: 'Both', icon: Layers },
              ].map(({ id, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setChosenMethod(id)}
                  aria-pressed={method === id}
                  className={`text-start p-3 rounded-2xl border transition-all ${method === id ? 'border-[#1266D6] bg-[#EAF4FF]' : 'border-slate-200 hover:border-[#1266D6]/40'}`}
                >
                  <Icon size={18} className="text-[#1266D6] mb-1" />
                  <p className="font-bold text-sm text-[#06245B]">{t(`verification.method.${id}`)}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">{t(`verification.method.${id}.desc`)}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {!canUploadOrEdit && storedMethod && (
          <div className="mb-4 flex flex-wrap items-center gap-2 text-xs" data-testid="method-summary">
            <Badge variant="info" size="xs">{t(`verification.method.${storedMethod}`)}</Badge>
            {(storedMethod === 'Documents' || storedMethod === 'Both') && (
              <Badge variant={verificationStatusVariant(status?.documentsStatus)} size="xs">
                {t('verification.track.Documents')}: {t(`verification.status.${status?.documentsStatus || 'Pending'}`)}
              </Badge>
            )}
            {(storedMethod === 'FieldVisit' || storedMethod === 'Both') && (
              <Badge variant={verificationStatusVariant(status?.fieldVisitStatus)} size="xs">
                {t('verification.track.FieldVisit')}: {t(`verification.status.${status?.fieldVisitStatus || 'Pending'}`)}
              </Badge>
            )}
          </div>
        )}

        {/* Verification Documents List */}
        {showDocList && (
        <div className="space-y-4 mb-6">
          {docTypes.map((docType) => {
            // Match against both enum string and human label
            const uploaded = status?.documents?.find(
              (d) => d.documentType === docType.typeKey
            )

            const isPendingUpload = uploadingDocType === docType.value

            return (
              <div
                key={docType.value}
                className="border border-slate-200/80 rounded-2xl p-4 sm:p-5 transition-all hover:border-[#1266D6]/40"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#EAF4FF] flex items-center justify-center shrink-0">
                      <FileText size={20} className="text-[#1266D6]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <h4 className="font-bold text-[#06245B] text-sm">
                          {t(docType.labelKey)}
                        </h4>
                        <Badge variant="navy" size="xs">{t('verification.optional')}</Badge>
                        {docType.base && (
                          <Badge variant="info" size="xs">{t('verification.baseDoc')}</Badge>
                        )}
                      </div>

                      {uploaded ? (
                        <div className="space-y-1">
                          <p className="text-xs font-medium text-slate-800 truncate" title={uploaded.fileName}>
                            {uploaded.fileName}
                          </p>
                          <div className="flex items-center gap-2 text-[11px] text-[#64748B] flex-wrap">
                            <span>{formatFileSize(uploaded.fileSizeBytes)}</span>
                            <span>•</span>
                            <span>{formatDateTime(uploaded.uploadedAtUtc, language)}</span>
                            <span>•</span>
                            <span className="font-semibold text-emerald-600">
                              {t('verification.uploaded2')}
                            </span>
                          </div>
                          {uploaded.rejectionReason && (
                            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 p-2 rounded-lg mt-2">
                              <strong>{t('verification.adminNote')}</strong>
                              {uploaded.rejectionReason}
                            </p>
                          )}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400">
                          {t('verification.noDocumentUploadedYet')}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 shrink-0">
                    {uploaded ? (
                      <>
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-semibold">
                          <CheckCircle size={14} />
                          <span>{t('verification.uploaded')}</span>
                        </div>
                        {canUploadOrEdit && (
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={<Trash2 size={16} className="text-rose-600" />}
                            onClick={() => deleteMutation.mutate(uploaded.id)}
                            loading={deleteMutation.isPending}
                            title={t('verification.deleteAndReplace')}
                          />
                        )}
                      </>
                    ) : (
                      (canUploadOrEdit || (canAddMissingBase && docType.base)) && (
                        <label>
                          <input
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0]
                              if (file) handleUpload(docType.value, file)
                            }}
                            disabled={isPendingUpload}
                          />
                          <Button
                            as="span"
                            size="sm"
                            variant="outline"
                            icon={<Upload size={16} />}
                            loading={isPendingUpload}
                            className="cursor-pointer"
                          >
                            {t('verification.uploadFile')}
                          </Button>
                        </label>
                      )
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
        )}

        {/* Submit / Resubmit Actions */}
        {canUploadOrEdit && (
          <div className="border-t pt-5 border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="text-xs text-slate-500 text-center sm:text-start">
              {showVisit && (
                <span className="text-[#1266D6] font-semibold block">{t('verification.fieldVisitNotice.title')}</span>
              )}
              {showDocs && (missingBase.length === 0 ? (
                <span className="text-emerald-700 font-semibold">✓ {t('verification.bothDocsReady')}</span>
              ) : (
                <span className="text-amber-700 font-semibold block">{t('verification.method.docsNeeded')}</span>
              ))}
            </div>

            <Button
              variant="primary"
              size="md"
              onClick={() => submitMutation.mutate(undefined)}
              loading={submitMutation.isPending}
              disabled={showDocs && missingBase.length > 0}
              className="w-full sm:w-auto font-bold"
            >
              {companyStatus === 'ChangesRequired'
                ? t('verification.resubmitAfterChanges')
                : t('verification.submitForAdminReview')}
            </Button>
          </div>
        )}
      </Card>

      {canUploadOrEdit && (
        <Card data-testid="unregistered-card">
          <h3 className="font-bold text-[#06245B] text-sm mb-1">{t('verification.unregistered.title')}</h3>
          <p className="text-xs text-slate-600 mb-3">{t('verification.unregistered.body')}</p>
          <ol className="list-decimal ps-5 text-xs text-slate-700 space-y-1 mb-4">
            <li>{t('verification.unregistered.step1')}</li>
            <li>{t('verification.unregistered.step2')}</li>
            <li>{t('verification.unregistered.step3')}</li>
          </ol>
          <Button
            variant="outline"
            size="md"
            onClick={() => submitMutation.mutate('FieldVisit')}
            loading={submitMutation.isPending}
            className="w-full sm:w-auto font-bold"
          >
            {t('verification.unregistered.submit')}
          </Button>
        </Card>
      )}

      {companyStatus !== 'Approved' && (
        <div className="text-center space-y-1" data-testid="verify-later">
          <Button variant="ghost" size="md" onClick={() => navigate('/dashboard')}>
            {t('verification.later.button')}
          </Button>
          <p className="text-xs text-slate-500">{t('verification.later.note')}</p>
        </div>
      )}
    </div>
  )
}
