import { useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft, Edit, Send, XCircle, Clock, MapPin, Calendar,
  Package, Banknote, FileText, ChevronDown, ChevronUp,
  Building2, CheckCircle
} from 'lucide-react'
import { rfqService } from '../shared/api/services/rfqService'
import { offerService } from '../shared/api/services/offerService'
import { useTranslation } from '../hooks/useTranslation'
import { useUnitLabel } from '../hooks/useLabels'
import { useGovernorates } from '../hooks/useGovernorates'
import ClosedSectorNotice from '../components/rfq/ClosedSectorNotice'
import { SpecValuesList } from '../components/rfq/SpecFields'
import { usePermissions } from '../hooks/usePermissions'
import { useToast } from '../hooks/useToast'
import Button from '../components/ui/Button'
import Card, { CardHeader } from '../components/ui/Card'
import Badge from '../components/ui/Badge'
import Modal from '../components/ui/Modal'
import { PageSpinner } from '../components/ui/Spinner'
import { formatDate, formatDateTime, formatCurrency } from '../utils/format'
import { statusMeta, rfqStatusOf } from '../utils/statusLabels'
import OfferComparisonCard from '../components/offers/OfferComparisonCard'
import { RfqPhotos, OfferPhotos } from '../components/photos/ServerPhotos'

export default function RfqDetailPage() {
  const { rfqId } = useParams()
  const { language, t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()
  const queryClient = useQueryClient()
  const { canManageRfqs, canSubmitOffers } = usePermissions()
  const isAr = language === 'ar'
  const unitLabel = useUnitLabel()
  const { place } = useGovernorates(isAr)

  const [confirmAction, setConfirmAction] = useState(null)
  const [acceptOfferId, setAcceptOfferId] = useState(null)
  const [rejectOfferId, setRejectOfferId] = useState(null)
  const [rejectReason, setRejectReason] = useState('')

  const errorText = (err, fallback) => err?.problem?.detail || fallback

  const { data: rfq, isLoading, error } = useQuery({
    queryKey: ['rfqs', rfqId],
    queryFn: () => rfqService.get(rfqId),
    enabled: !!rfqId,
  })

  // Buyer: load all offers for this RFQ
  const isOwnerBuyer = rfq?.isOwner && canManageRfqs
  const { data: offers, isLoading: offersLoading } = useQuery({
    queryKey: ['offers', 'by-rfq', rfqId],
    queryFn: () => offerService.getForRfq(rfqId),
    enabled: !!rfqId && !!isOwnerBuyer,
  })

  // Supplier: load their own offer for this RFQ
  const { data: myOffer } = useQuery({
    queryKey: ['offers', 'mine-for-rfq', rfqId],
    queryFn: () => offerService.getMyOfferForRfq(rfqId),
    enabled: !!rfqId && canSubmitOffers && !canManageRfqs,
  })

  const invalidateRfq = () => {
    queryClient.invalidateQueries({ queryKey: ['rfqs', rfqId] })
    queryClient.invalidateQueries({ queryKey: ['rfqs', 'mine'] })
  }

  // A demand stored while its sector was closed: after the sector opens the buyer says whether they still need it.
  const confirmDemandMutation = useMutation({
    mutationFn: () => rfqService.confirmDemand(rfqId),
    onSuccess: () => {
      toast.success(t('rfqDetail.confirmDemand.done'))
      invalidateRfq()
    },
    onError: (err) => toast.error(errorText(err, t('rfqDetail.confirmDemand.failed'))),
  })

  const publishMutation = useMutation({
    mutationFn: () => rfqService.publish(rfqId),
    onSuccess: () => {
      toast.success(t('rfqDetail.rfqPublishedSuccessfully'))
      invalidateRfq()
      setConfirmAction(null)
    },
    onError: (err) => toast.error(errorText(err, t('rfqDetail.failedToPublishRfq'))),
  })

  const closeMutation = useMutation({
    mutationFn: () => rfqService.close(rfqId),
    onSuccess: () => {
      toast.success(t('rfqDetail.rfqClosed'))
      invalidateRfq()
      setConfirmAction(null)
    },
    onError: (err) => toast.error(errorText(err, t('rfqDetail.failedToCloseRfq'))),
  })

  const cancelMutation = useMutation({
    mutationFn: () => rfqService.cancel(rfqId),
    onSuccess: () => {
      toast.success(t('rfqDetail.rfqCancelled'))
      invalidateRfq()
      setConfirmAction(null)
    },
    onError: (err) => toast.error(errorText(err, t('rfqDetail.failedToCancelRfq'))),
  })

  const acceptOfferMutation = useMutation({
    mutationFn: (offerId) => offerService.accept(offerId),
    onSuccess: (res) => {
      toast.success(t('rfqDetail.offerAcceptedAndDeal'))
      invalidateRfq()
      queryClient.invalidateQueries({ queryKey: ['offers'] })
      queryClient.invalidateQueries({ queryKey: ['deals'] })
      setAcceptOfferId(null)
      if (res?.dealId) navigate(`/deals/${res.dealId}`)
    },
    onError: (err) => toast.error(errorText(err, t('rfqDetail.failedToAcceptOffer'))),
  })

  const rejectOfferMutation = useMutation({
    mutationFn: ({ offerId, reason }) => offerService.reject(offerId, reason),
    onSuccess: () => {
      toast.success(t('rfqDetail.offerRejected'))
      queryClient.invalidateQueries({ queryKey: ['offers'] })
      setRejectOfferId(null)
      setRejectReason('')
    },
    onError: (err) => toast.error(errorText(err, t('rfqDetail.failedToRejectOffer'))),
  })

  if (isLoading) return <PageSpinner />

  if (error || !rfq) {
    return (
      <div className="text-center py-16">
        <p className="text-[#EF4444] mb-4">{t('rfqDetail.rfqNotFound')}</p>
        <Button variant="outline" onClick={() => navigate('/rfqs')}>
          {t('rfqDetail.backToRfqs')}
        </Button>
      </div>
    )
  }

  const canPublish = rfq.isOwner && rfq.status === 'Draft'
  const waitingStatus = rfq.displayStatus === 'WaitingForSector' || rfq.displayStatus === 'WaitingForConfirmation' ? rfq.displayStatus : null
  const canClose = rfq.isOwner && rfq.status === 'Published' && !waitingStatus
  const canCancel = rfq.isOwner && (rfq.status === 'Draft' || rfq.status === 'Published')
  const canEdit = rfq.isOwner && rfq.status === 'Draft'
  const isMutating =
    publishMutation.isPending ||
    closeMutation.isPending ||
    cancelMutation.isPending ||
    acceptOfferMutation.isPending ||
    rejectOfferMutation.isPending

  const rfqItems = rfq.items || []

  const categoryName = isAr
    ? (rfq.targetCategoryNameAr || rfq.targetCategoryNameEn)
    : (rfq.targetCategoryNameEn || rfq.targetCategoryNameAr)

  return (
    <div className="max-w-5xl mx-auto space-y-6 animate-fade-in">
      {rfq.isOwner && waitingStatus === 'WaitingForSector' && (
        <div role="status" data-testid="rfq-waiting-notice" className="rounded-xl border border-[#1266D6]/30 bg-[#EAF4FF] p-4">
          <p className="text-sm font-semibold text-[#06245B]">{t('rfqDetail.waiting.title')}</p>
          <p className="text-sm text-[#64748B] mt-0.5">{t('rfqDetail.waiting.body')}</p>
        </div>
      )}
      {rfq.isOwner && waitingStatus === 'WaitingForConfirmation' && (
        <div role="status" data-testid="rfq-confirm-demand" className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-3">
          <div>
            <p className="text-sm font-semibold text-[#06245B]">{t('rfqDetail.confirmDemand.title')}</p>
            <p className="text-sm text-[#64748B] mt-0.5">{t('rfqDetail.confirmDemand.body')}</p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <Button size="sm" loading={confirmDemandMutation.isPending} onClick={() => confirmDemandMutation.mutate()}>
              {t('rfqDetail.confirmDemand.yes')}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setConfirmAction('cancel')}>
              {t('rfqDetail.confirmDemand.no')}
            </Button>
          </div>
        </div>
      )}
      {rfq.isOwner && rfq.sectorClosed && !waitingStatus && <ClosedSectorNotice />}
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div className="flex items-start gap-3">
          <button
            onClick={() => navigate('/rfqs')}
            className="mt-1 p-2 rounded-lg hover:bg-[#EAF4FF] text-[#64748B] hover:text-[#06245B] transition-colors"
            aria-label={t('common.back')}
          >
            <ArrowLeft size={20} className="rtl:rotate-180" />
          </button>
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-xs font-mono text-[#64748B] bg-[#F4F7FB] px-2 py-1 rounded">
                {rfq.rfqNumber}
              </span>
              <Badge variant={statusMeta('rfq', rfqStatusOf(rfq), isAr).variant}>
                {statusMeta('rfq', rfqStatusOf(rfq), isAr).label}
              </Badge>
              {rfq.targetSupplierCompanyId && !isOwnerBuyer && (
                <Badge variant="info">
                  {t('rfqDetail.sentDirectlyToYou')}
                </Badge>
              )}
              {rfq.targetSupplierCompanyId && isOwnerBuyer && (
                <Badge variant="purple">
                  {t('rfqDetail.targetedTo', { name: rfq.targetSupplierCompanyName || t('rfqDetail.selectedSupplier') })}
                </Badge>
              )}
            </div>
            <h1 className="text-xl font-bold text-[#06245B] mt-1">{rfq.title}</h1>
            <p className="text-sm text-[#64748B] mt-0.5">
              {t('rfqDetail.buyer')}{' '}
              <Link to={`/buyers/${rfq.buyerCompanyId}`} className="hover:text-[#1266D6] hover:underline font-semibold">
                {rfq.buyerCompanyName}
              </Link>
              {rfq.publishedAtUtc && ` · ${t('rfqDetail.published')} ${formatDate(rfq.publishedAtUtc)}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {canEdit && (
            <Button
              variant="outline"
              size="sm"
              icon={<Edit size={16} />}
              onClick={() => navigate(`/rfqs/${rfqId}/edit`)}
            >
              {t('common.edit')}
            </Button>
          )}
          {canPublish && (
            <Button
              variant="primary"
              size="sm"
              icon={<Send size={16} />}
              onClick={() => setConfirmAction('publish')}
              loading={publishMutation.isPending}
            >
              {t('rfqDetail.publish')}
            </Button>
          )}
          {canClose && (
            <Button
              variant="secondary"
              size="sm"
              icon={<Clock size={16} />}
              onClick={() => setConfirmAction('close')}
              loading={closeMutation.isPending}
            >
              {t('common.close')}
            </Button>
          )}
          {canCancel && (
            <Button
              variant="danger"
              size="sm"
              icon={<XCircle size={16} />}
              onClick={() => setConfirmAction('cancel')}
              loading={cancelMutation.isPending}
            >
              {t('common.cancel')}
            </Button>
          )}
          {/* Supplier submit offer button */}
          {canSubmitOffers && !canManageRfqs && rfq.status === 'Published' && !myOffer && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => navigate(`/rfqs/${rfqId}/submit-offer`)}
            >
              {t('rfqDetail.submitOffer')}
            </Button>
          )}
        </div>
      </div>

      {/* Main info */}
      <div className="grid md:grid-cols-2 gap-5">
        {/* Details */}
        <Card>
          <CardHeader title={t('rfqDetail.requestDetails')} />
          <dl className="space-y-3 text-sm">
            {categoryName && (
              <div className="flex items-start gap-2">
                <FileText size={15} className="text-[#1266D6] mt-0.5 shrink-0" />
                <div>
                  <dt className="text-[#64748B] text-xs">{t('rfqDetail.targetCategory')}</dt>
                  <dd className="font-medium text-[#1E293B]">{categoryName}</dd>
                </div>
              </div>
            )}
            <div className="flex items-start gap-2">
              <MapPin size={15} className="text-[#1266D6] mt-0.5 shrink-0" />
              <div>
                <dt className="text-[#64748B] text-xs">{t('rfqDetail.deliveryAddress')}</dt>
                <dd className="font-medium text-[#1E293B]">
                  {[rfq.deliveryAddress, place([rfq.deliveryCity, rfq.deliveryGovernorate].filter(Boolean).join(', '))].filter(Boolean).join(', ')}
                </dd>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Calendar size={15} className="text-[#1266D6] mt-0.5 shrink-0" />
              <div>
                <dt className="text-[#64748B] text-xs">{t('rfqDetail.closingDate')}</dt>
                <dd className="font-medium text-[#1E293B]">{formatDate(rfq.closingDateUtc)}</dd>
              </div>
            </div>
            {rfq.requiredDeliveryDateUtc && (
              <div className="flex items-start gap-2">
                <Calendar size={15} className="text-[#1266D6] mt-0.5 shrink-0" />
                <div>
                  <dt className="text-[#64748B] text-xs">{t('rfqDetail.requiredDeliveryDate')}</dt>
                  <dd className="font-medium text-[#1E293B]">{formatDate(rfq.requiredDeliveryDateUtc)}</dd>
                </div>
              </div>
            )}
            {rfq.targetBudget && (
              <div className="flex items-start gap-2">
                <Banknote size={15} className="text-[#1266D6] mt-0.5 shrink-0" />
                <div>
                  <dt className="text-[#64748B] text-xs">{t('rfqDetail.targetBudget')}</dt>
                  <dd className="font-medium text-[#1E293B]">{formatCurrency(rfq.targetBudget)}</dd>
                </div>
              </div>
            )}
            {rfq.targetSupplierCompanyId && isOwnerBuyer && (
              <div className="flex items-start gap-2 col-span-full bg-blue-50/50 p-2.5 rounded-xl border border-blue-100">
                <Building2 size={15} className="text-[#1266D6] mt-0.5 shrink-0" />
                <div>
                  <dt className="text-[#64748B] text-xs">{t('rfqDetail.directlyTargetedSupplier')}</dt>
                  <dd className="font-semibold text-[#06245B]">
                    {rfq.targetSupplierCompanyName || rfq.targetSupplierCompanyId}
                    <span className="ms-2 text-xs font-normal text-slate-500">
                      {offers && offers.some((o) => o.supplierCompanyId === rfq.targetSupplierCompanyId)
                        ? (t('rfqDetail.offerReceivedFromSupplier'))
                        : (t('rfqDetail.awaitingSupplierProposal'))}
                    </span>
                  </dd>
                </div>
              </div>
            )}
            {rfq.targetSupplierCompanyId && !isOwnerBuyer && (
              <div className="flex items-start gap-2 col-span-full bg-blue-50/50 p-2.5 rounded-xl border border-blue-100">
                <CheckCircle size={15} className="text-[#1266D6] mt-0.5 shrink-0" />
                <div>
                  <dt className="text-[#64748B] text-xs">{t('rfqDetail.exclusiveRequest')}</dt>
                  <dd className="font-semibold text-[#06245B]">
                    {t('rfqDetail.thisRfqWasSent')}
                  </dd>
                </div>
              </div>
            )}
          </dl>

          {rfq.description && (
            <div className="mt-4 pt-4 border-t border-[rgba(6,36,91,0.06)]">
              <p className="text-xs text-[#64748B] mb-1">{t('rfqDetail.description')}</p>
              <p className="text-sm text-[#475569] whitespace-pre-wrap">{rfq.description}</p>
            </div>
          )}
          {rfq.notes && (
            <div className="mt-3">
              <p className="text-xs text-[#64748B] mb-1">{t('shipmentPage.notes')}</p>
              <p className="text-sm text-[#475569] whitespace-pre-wrap">{rfq.notes}</p>
            </div>
          )}
          <RfqPhotos rfqId={rfq.id} />
        </Card>

        {/* Line items */}
        <Card>
          <CardHeader
            title={t('rfqDetail.lineItemsCount', { count: rfqItems.length })}
          />
          <div className="space-y-3">
            {rfqItems.map((item) => (
              <div key={item.id} className="p-3 bg-[#F4F7FB] rounded-lg">
                <div className="flex items-start justify-between gap-2 mb-1">
                  <p className="font-medium text-sm text-[#1E293B]">{item.materialName}</p>
                  <span className="text-xs bg-[#EAF4FF] text-[#1266D6] px-2 py-0.5 rounded font-mono shrink-0">
                    #{item.lineNumber}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-[#64748B] mt-2">
                  <div>
                    <span className="text-[#94A3B8]">{t('rfqDetail.qty')} </span>
                    <span className="text-[#1E293B] font-medium">{item.quantity} {unitLabel(item.unitCode)}</span>
                  </div>
                  {item.targetPricePerUnit && (
                    <div>
                      <span className="text-[#94A3B8]">{t('rfqDetail.target')} </span>
                      <span className="text-[#1E293B] font-medium">{formatCurrency(item.targetPricePerUnit)}</span>
                    </div>
                  )}
                </div>
                <SpecValuesList display={item.specDisplay} />
                {item.specifications && (
                  <p className="text-xs text-[#475569] mt-2 line-clamp-2">{item.specifications}</p>
                )}
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Supplier: My submitted offer */}
      {canSubmitOffers && !canManageRfqs && myOffer && (
        <Card>
          <CardHeader
            title={t('rfqDetail.mySubmittedOffer')}
            subtitle={t('rfqDetail.yourCurrentOfferFor')}
          />
          <OfferComparisonCard offer={myOffer} extra={<OfferPhotos offerId={myOffer.id} />} />
          {myOffer.status === 'Submitted' && (
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate(`/offers/${myOffer.id}/revise`)}
              >
                {t('rfqDetail.reviseOffer')}
              </Button>
              <Link to={`/offers/${myOffer.id}/revisions`}>
                <Button variant="ghost" size="sm">
                  {t('rfqDetail.revisionHistory')}
                </Button>
              </Link>
            </div>
          )}
        </Card>
      )}

      {/* Buyer: Incoming offers */}
      {isOwnerBuyer && (
        <Card>
          <CardHeader
            title={t('rfqDetail.incomingOffers')}
            subtitle={t('rfqDetail.supplierOffersForThis')}
          />
          {offersLoading ? (
            <div className="text-center py-8 text-[#64748B] text-sm">
              {t('rfqDetail.loadingOffers')}
            </div>
          ) : !offers || offers.length === 0 ? (
            <div className="text-center py-8">
              <Package size={40} className="mx-auto text-[#CBD5E1] mb-3" />
              <p className="text-[#64748B] text-sm">
                {t('rfqDetail.noOffersYet')}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {offers.map((offer) => (
                <OfferComparisonCard
                  key={offer.id}
                  offer={offer}
                  canAccept={rfq.status === 'Published' || rfq.status === 'Closed'}
                  onAccept={() => setAcceptOfferId(offer.id)}
                  onReject={() => setRejectOfferId(offer.id)}
                  extra={<OfferPhotos offerId={offer.id} />}
                />
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Confirm Publish Modal */}
      <Modal
        open={confirmAction === 'publish'}
        onClose={() => setConfirmAction(null)}
        title={t('rfqDetail.publishRfq')}
      >
        <p className="text-[#475569] mb-6">
          {t('rfqDetail.thisRfqWillBecome')}
        </p>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={() => setConfirmAction(null)} disabled={isMutating}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" onClick={() => publishMutation.mutate()} loading={publishMutation.isPending}>
            {t('rfqDetail.publish')}
          </Button>
        </div>
      </Modal>

      {/* Confirm Close Modal */}
      <Modal
        open={confirmAction === 'close'}
        onClose={() => setConfirmAction(null)}
        title={t('rfqDetail.closeRfq')}
      >
        <p className="text-[#475569] mb-6">
          {t('rfqDetail.theRfqWillBe')}
        </p>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={() => setConfirmAction(null)} disabled={isMutating}>
            {t('common.cancel')}
          </Button>
          <Button variant="secondary" onClick={() => closeMutation.mutate()} loading={closeMutation.isPending}>
            {t('rfq.close')}
          </Button>
        </div>
      </Modal>

      {/* Confirm Cancel Modal */}
      <Modal
        open={confirmAction === 'cancel'}
        onClose={() => setConfirmAction(null)}
        title={t('rfqDetail.cancelRfq')}
      >
        <p className="text-[#475569] mb-6">
          {t('rfqDetail.thisActionCannotBe')}
        </p>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={() => setConfirmAction(null)} disabled={isMutating}>
            {t('rfqDetail.goBack')}
          </Button>
          <Button variant="danger" onClick={() => cancelMutation.mutate()} loading={cancelMutation.isPending}>
            {t('rfq.cancel')}
          </Button>
        </div>
      </Modal>

      {/* Accept Offer Modal */}
      <Modal
        open={!!acceptOfferId}
        onClose={() => setAcceptOfferId(null)}
        title={t('rfqDetail.acceptOffer')}
      >
        <p className="text-[#475569] mb-6">
          {t('rfqDetail.acceptingThisOfferWill')}
        </p>
        <div className="flex justify-end gap-3">
          <Button
            variant="outline"
            onClick={() => setAcceptOfferId(null)}
            disabled={acceptOfferMutation.isPending}
          >
            {t('common.cancel')}
          </Button>
          <Button
            variant="primary"
            onClick={() => acceptOfferId && acceptOfferMutation.mutate(acceptOfferId)}
            loading={acceptOfferMutation.isPending}
          >
            {t('rfqDetail.acceptCreateDeal')}
          </Button>
        </div>
      </Modal>

      {/* Reject Offer Modal */}
      <Modal
        open={!!rejectOfferId}
        onClose={() => { setRejectOfferId(null); setRejectReason('') }}
        title={t('rfqDetail.rejectOffer')}
      >
        <div className="space-y-4 mb-6">
          <p className="text-[#475569]">
            {t('rfqDetail.pleaseProvideAReason')}
          </p>
          <textarea
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder={t('rfqDetail.rejectionReason')}
            rows={3}
            className="w-full px-3 py-2 rounded-lg border border-[rgba(6,36,91,0.12)] text-sm
                       focus:outline-none focus:border-[#1266D6] focus:ring-2 focus:ring-[#1266D6]/10
                       resize-none text-[#1E293B]"
          />
        </div>
        <div className="flex justify-end gap-3">
          <Button
            variant="outline"
            onClick={() => { setRejectOfferId(null); setRejectReason('') }}
            disabled={rejectOfferMutation.isPending}
          >
            {t('common.cancel')}
          </Button>
          <Button
            variant="danger"
            onClick={() =>
              rejectOfferId &&
              rejectOfferMutation.mutate({ offerId: rejectOfferId, reason: rejectReason })
            }
            loading={rejectOfferMutation.isPending}
          >
            {t('rfqDetail.rejectOffer')}
          </Button>
        </div>
      </Modal>
    </div>
  )
}