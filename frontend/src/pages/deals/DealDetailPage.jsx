
import { useEffect, useMemo, useState } from 'react'
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft, CheckCircle, XCircle, AlertTriangle,
  Truck, Star, RefreshCw
} from 'lucide-react'

import { dealService } from '../../shared/api/services/dealService'
import { useTranslation } from '../../hooks/useTranslation'
import { usePermissions } from '../../hooks/usePermissions'
import { useAuthStore } from '../../store/authStore'
import { useToast } from '../../hooks/useToast'

import Button from '../../components/ui/Button'
import Card, { CardHeader, CardDivider } from '../../components/ui/Card'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import { PageSpinner } from '../../components/ui/Spinner'

import { formatCurrency, formatDate } from '../../utils/format'
import OrderStatusBadge from '../../components/orders/OrderStatusBadge'
import OrderTimeline from '../../components/orders/OrderTimeline'
import PaymentReceiptsCard from '../../components/orders/PaymentReceiptsCard'
import ShipmentTrackingCard from '../../components/orders/ShipmentTrackingCard'
import PurchaseOrderCard from '../../components/orders/PurchaseOrderCard'
import DealContactCard from '../../components/orders/DealContactCard'
import DirectOrderCard from '../../components/orders/DirectOrderCard'
import DisputeCard from '../../components/orders/DisputeCard'
import { translateErrorCodes } from '../../shared/api/axios'
import { enumLabel } from '../../hooks/useLabels'
import { paymentTermsText } from '../../hooks/useLabels'
import { paymentPlanText } from '../../utils/paymentPlan'

const disputeCategories = [
  { value: 1, labelKey: 'dispute.category.QualityDefect' },
  { value: 2, labelKey: 'dispute.category.QuantityMismatch' },
  { value: 3, labelKey: 'dispute.category.LateDelivery' },
  { value: 4, labelKey: 'dispute.category.DamagedGoods' },
  { value: 5, labelKey: 'dispute.category.NonDelivery' },
  { value: 6, labelKey: 'dispute.category.TermsViolation' },
  { value: 99, labelKey: 'dispute.category.Other' },
]

const normalizeId = (value) => String(value ?? '').trim().toLowerCase()

const toArray = (value) => {
  if (Array.isArray(value)) return value
  if (Array.isArray(value?.items)) return value.items
  if (Array.isArray(value?.data)) return value.data
  if (Array.isArray(value?.results)) return value.results
  return []
}

const getErrorMessage = (error, fallback) =>
  translateErrorCodes(error?.problem) ||
  error?.message ||
  error?.problem?.detail ||
  error?.response?.data?.detail ||
  error?.response?.data?.title ||
  error?.message ||
  fallback

export default function DealDetailPage() {
  const { dealId } = useParams()
  const navigate = useNavigate()
  const { hash } = useLocation()
  const queryClient = useQueryClient()
  const toast = useToast()

  const { language, t } = useTranslation()
  const isAr = language === 'ar'

  const {
    canManageDeals,
    isSalesManager,
    isOwner,
    isAdmin,
    isProcurementManager,
  } = usePermissions()

  const user = useAuthStore((state) => state.user)
  const currentCompanyId = normalizeId(user?.company?.id)

  // Modal state
  const [showCancel, setShowCancel] = useState(false)
  const [showComplete, setShowComplete] = useState(false)
  const [showDelivered, setShowDelivered] = useState(false)
  const [showDispute, setShowDispute] = useState(false)
  const [showReview, setShowReview] = useState(false)

  // Form state
  const [cancelReason, setCancelReason] = useState('')
  const [disputeCategory, setDisputeCategory] = useState(1)
  const [disputeDescription, setDisputeDescription] = useState('')
  const [reviewRating, setReviewRating] = useState(5)
  const [reviewComment, setReviewComment] = useState('')

  // Queries
  const {
    data: deal,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ['deals', dealId],
    queryFn: () => dealService.get(dealId),
    enabled: Boolean(dealId),
  })

  const {
    data: shipmentsResponse,
    isLoading: shipmentsLoading,
    isError: shipmentsError,
    refetch: refetchShipments,
  } = useQuery({
    queryKey: ['deals', dealId, 'shipments'],
    queryFn: () => dealService.getDealShipments(dealId),
    enabled: Boolean(dealId),
  })

  // Same query key as PaymentReceiptsCard (shared cache): needed to know whether a balance is due.
  const { data: payments } = useQuery({
    queryKey: ['deals', dealId, 'payments'],
    queryFn: () => dealService.getPayments(dealId),
    enabled: Boolean(dealId) && Boolean(deal?.purchaseOrderConfirmed),
  })

  const shipments = useMemo(
    () => toArray(shipmentsResponse),
    [shipmentsResponse]
  )

  const {
    data: reviewsResponse,
    isLoading: reviewsLoading,
    isError: reviewsError,
  } = useQuery({
    queryKey: ['deals', dealId, 'reviews'],
    queryFn: () => dealService.getDealReviews(dealId),
    enabled: Boolean(dealId) && deal?.status === 'Completed',
  })

  const reviews = useMemo(
    () => toArray(reviewsResponse),
    [reviewsResponse]
  )

  // Shared query invalidation
  const refreshDealData = async ({ includeReviews = true } = {}) => {
    const keys = [
      ['deals', dealId],
      ['deals'],
      ['deals', 'mine'],
    ]

    if (includeReviews) {
      keys.push(['deals', dealId, 'reviews'])
    }

    await Promise.all(
      keys.map((queryKey) =>
        queryClient.invalidateQueries({ queryKey })
      )
    )
  }

  // Mutations
  const [deliveryAddress, setDeliveryAddress] = useState('')
  const confirmMutation = useMutation({
    mutationFn: () => dealService.confirm(dealId, needsAddress ? deliveryAddress.trim() : undefined),
    onSuccess: async () => {
      toast.success(t('order.toast.poConfirmed'))
      await refreshDealData()
    },
    onError: (err) => {
      toast.error(getErrorMessage(err, t('order.toast.actionFailed')))
    },
  })

  const deliveredMutation = useMutation({
    mutationFn: () => dealService.markDelivered(dealId),
    onSuccess: async () => {
      toast.success(t('order.toast.delivered'))
      setShowDelivered(false)
      await refreshDealData()
    },
    onError: (err) => {
      toast.error(getErrorMessage(err, t('order.toast.actionFailed')))
    },
  })

  const completeMutation = useMutation({
    mutationFn: () => dealService.complete(dealId),
    onSuccess: async () => {
      toast.success(t('dealDetail.dealCompleted'))
      setShowComplete(false)
      await refreshDealData()
    },
    onError: (err) => {
      toast.error(getErrorMessage(
        err,
        t('dealDetail.failedToCompleteDeal')
      ))
    },
  })

  const cancelMutation = useMutation({
    mutationFn: () => dealService.cancel(dealId, cancelReason.trim()),
    onSuccess: async () => {
      toast.success(t('dealDetail.dealCancelled'))
      setShowCancel(false)
      setCancelReason('')
      await refreshDealData()
    },
    onError: (err) => {
      toast.error(getErrorMessage(
        err,
        t('dealDetail.failedToCancelDeal')
      ))
    },
  })

  const disputeMutation = useMutation({
    mutationFn: () =>
      dealService.openDispute(
        dealId,
        Number(disputeCategory),
        disputeDescription.trim()
      ),
    onSuccess: async () => {
      toast.success(t('dealDetail.disputeOpened'))
      setShowDispute(false)
      setDisputeDescription('')
      setDisputeCategory(1)
      await refreshDealData()
    },
    onError: (err) => {
      toast.error(getErrorMessage(
        err,
        t('dealDetail.failedToOpenDispute')
      ))
    },
  })

  const reviewMutation = useMutation({
    mutationFn: () =>
      dealService.submitReview(
        dealId,
        reviewRating,
        reviewComment.trim()
      ),
    onSuccess: async () => {
      toast.success(t('dealDetail.reviewSubmitted'))
      setShowReview(false)
      setReviewComment('')
      setReviewRating(5)
      await refreshDealData()
    },
    onError: (err) => {
      toast.error(getErrorMessage(
        err,
        t('dealDetail.failedToSubmitReview')
      ))
    },
  })

  // L-05: links to a shipment land on its tracking card (the one place a shipment is shown).
  useEffect(() => {
    if (isLoading || hash !== '#shipment-tracking') return
    document.getElementById('shipment-tracking')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [isLoading, hash])

  // Loading and error states
  if (isLoading) return <PageSpinner />

  if (isError || !deal) {
    const statusCode =
      error?.status ||
      error?.response?.status

    const is404 = statusCode === 404

    return (
      <div className="max-w-md mx-auto mt-8 p-8 md:p-12 text-center space-y-4 bg-white rounded-3xl border border-slate-200">
        <div className="w-14 h-14 rounded-full bg-slate-100 flex items-center justify-center mx-auto">
          <AlertTriangle size={28} className="text-slate-400" />
        </div>

        <h2 className="text-lg font-bold text-[#06245B]">
          {is404
            ? (t('dealDetail.dealNotFound'))
            : (t('dealDetail.couldNotLoadDeal'))}
        </h2>

        <p className="text-sm text-slate-500">
          {is404
            ? (t('dealDetail.theDealMayNot'))
            : (t('dealDetail.checkYourConnectionAnd'))}
        </p>

        {!is404 && (
          <Button variant="outline" onClick={() => refetch()}>
            <RefreshCw size={15} className="me-2" />
            {t('myOffers.retry')}
          </Button>
        )}

        <Button variant="outline" onClick={() => navigate('/deals')}>
          {t('dealDetail.backToDeals2')}
        </Button>
      </div>
    )
  }

  // Deal participants and permissions
  const buyerCompanyId = normalizeId(deal.buyerCompanyId)
  const supplierCompanyId = normalizeId(deal.supplierCompanyId)

  const isBuyer = Boolean(
    currentCompanyId && currentCompanyId === buyerCompanyId
  )

  const isSupplier = Boolean(
    currentCompanyId && currentCompanyId === supplierCompanyId
  )

  const isParticipant = isBuyer || isSupplier

  const poConfirmed = Boolean(deal.purchaseOrderConfirmed)
  const canConfirm =
    deal.status === 'Confirmed' && !poConfirmed && (
    (isBuyer &&
      !deal.confirmedByBuyer &&
      (isProcurementManager || isOwner || isAdmin)) ||
    (isSupplier &&
      !deal.confirmedBySupplier &&
      (isSalesManager || isOwner || isAdmin)))

  // RFQ deals: the buyer gives the exact delivery address here (the RFQ form no longer asks for it).
  const needsAddress = canConfirm && isBuyer && deal.dealSource === 'Rfq'

  // Buyer: goods received and match the spec (DepositPaid -> Delivered).
  const canMarkDelivered =
    isBuyer && deal.status === 'DepositPaid' && (isProcurementManager || isOwner || isAdmin)

  // Supplier closes the order after delivery (Delivered -> Completed). The backend enforces the transition table.
  const canComplete =
    isSupplier && canManageDeals && deal.status === 'Delivered' && Number(payments?.expectedBalance) === 0

  const canCancel =
    isParticipant &&
    canManageDeals &&
    ['Confirmed', 'DepositPaid'].includes(deal.status)

  const canDispute =
    isParticipant &&
    canManageDeals &&
    poConfirmed &&
    ['Confirmed', 'DepositPaid', 'Delivered', 'Completed'].includes(deal.status)

  const hasReviewed = reviews.some(
    (review) =>
      normalizeId(review.reviewerCompanyId) === currentCompanyId
  )

  const canReview =
    isParticipant &&
    canManageDeals &&
    deal.status === 'Completed' &&
    !hasReviewed

  const terms = deal.commercialTerms
  const lineItems = toArray(terms?.items)
  const disputes = toArray(deal.disputes)

  const canSubmitCancel = cancelReason.trim().length >= 3
  const canSubmitDispute = disputeDescription.trim().length >= 10

  return (
    <div className="max-w-5xl mx-auto space-y-6 animate-fade-in">

      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/deals')}
            aria-label={t('dealDetail.backToDeals')}
            className="mt-1 shrink-0 p-2 rounded-lg hover:bg-[#EAF4FF] text-[#64748B] hover:text-[#06245B] transition-colors"
          >
            <ArrowLeft size={20} className={isAr ? 'rotate-180' : ''} />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-xs font-mono text-[#64748B] bg-[#F4F7FB] px-2 py-1 rounded">
                {deal.referenceNumber || deal.dealNumber || deal.id}
              </span>
              {deal.referenceNumber && deal.dealNumber && deal.referenceNumber !== deal.dealNumber && (
                <span className="text-[11px] font-mono text-[#94A3B8]" dir="ltr">{t('order.internalRef', { number: deal.dealNumber })}</span>
              )}

              <OrderStatusBadge status={deal.status} source={deal.dealSource} />
            </div>

            <h1 className="text-xl font-bold text-[#06245B] mt-2 break-words">
              {deal.rfqTitle || (t('dealDetail.deal'))}
            </h1>

            <p className="text-sm text-[#64748B] mt-1 flex flex-wrap items-center gap-x-1 gap-y-1">
              {t('rfqDetail.buyer')}
              <Link
                to={`/buyers/${deal.buyerCompanyId}`}
                className="hover:text-[#1266D6] hover:underline font-semibold"
              >
                {deal.buyerCompanyName || '—'}
              </Link>

              <span className="mx-1">·</span>

              {t('negotiationOffer.supplier')}
              <Link
                to={`/suppliers/${deal.supplierCompanyId}`}
                className="hover:text-[#1266D6] hover:underline font-semibold"
              >
                {deal.supplierCompanyName || '—'}
              </Link>
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 flex-wrap">
          {needsAddress && (
            <div className="w-full sm:w-80">
              <label htmlFor="po-delivery-address" className="block text-sm font-medium text-[#475569] mb-1">
                {t('order.po.deliveryAddress')} *
              </label>
              <input
                id="po-delivery-address"
                className="w-full h-10 px-3 rounded-lg border border-[rgba(6,36,91,0.15)] text-sm"
                maxLength={300}
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
              />
              <p className="text-xs text-[#64748B] mt-1">
                {deliveryAddress.trim() ? t('order.po.deliveryAddressHint') : t('order.po.deliveryAddressRequired')}
              </p>
            </div>
          )}
          {canConfirm && (
            <Button
              variant="primary"
              size="sm"
              icon={<CheckCircle size={16} />}
              onClick={() => confirmMutation.mutate()}
              loading={confirmMutation.isPending}
              disabled={confirmMutation.isPending || (needsAddress && !deliveryAddress.trim())}
            >
              {t('order.action.confirmPo')}
            </Button>
          )}

          {canMarkDelivered && (
            <Button
              variant="primary"
              size="sm"
              icon={<CheckCircle size={16} />}
              onClick={() => setShowDelivered(true)}
            >
              {t('order.action.markDelivered')}
            </Button>
          )}

          {canComplete && (
            <Button
              variant="outline"
              size="sm"
              icon={<CheckCircle size={16} />}
              onClick={() => setShowComplete(true)}
            >
              {t('dealDetail.completeDeal')}
            </Button>
          )}

          {canReview && (
            <Button
              variant="outline"
              size="sm"
              icon={<Star size={16} />}
              onClick={() => setShowReview(true)}
            >
              {t('dealDetail.rateTheOtherParty')}
            </Button>
          )}

          {canDispute && (
            <Button
              variant="outline"
              size="sm"
              icon={<AlertTriangle size={16} />}
              onClick={() => setShowDispute(true)}
            >
              {t('dealDetail.openDispute')}
            </Button>
          )}

          {canCancel && (
            <Button
              variant="danger"
              size="sm"
              icon={<XCircle size={16} />}
              onClick={() => setShowCancel(true)}
            >
              {t('common.cancel')}
            </Button>
          )}
        </div>
      </div>

      {/* Status Timeline */}
      <Card>
        <CardHeader title={t('dealDetail.orderStatus')} />
        {deal.status === 'Legacy' && (
          <p className="mb-3 text-xs text-amber-700 bg-amber-50 rounded-lg p-2">{t('order.legacyNotice')}</p>
        )}
        <OrderTimeline deal={deal} />
      </Card>

      {/* Contacts: mobile / WhatsApp / address after both confirm the PO (enforced by the API) */}
      <DealContactCard
        contacts={deal.contacts}
        dealNumber={deal.dealNumber}
        viewer={isBuyer ? 'buyer' : isSupplier ? 'supplier' : 'admin'}
      />

      {/* Item 12: direct order awaiting the supplier's confirmation, or a new price awaiting the buyer */}
      <DirectOrderCard
        deal={deal}
        viewer={isBuyer ? 'buyer' : isSupplier ? 'supplier' : 'admin'}
        canAct={canManageDeals}
        onChanged={() => refreshDealData({ includeReviews: false })}
      />

      {/* Numbered purchase order + PDF (only once the order is agreed) */}
      {!['Cancelled', 'Legacy', 'AwaitingQuotes', 'QuotesReceived'].includes(deal.status) && (
        <PurchaseOrderCard dealId={dealId} />
      )}

      {/* Payments: deposit / balance receipts (after both parties confirmed the PO) */}
      {poConfirmed && !['Cancelled', 'Legacy'].includes(deal.status) && (
        <PaymentReceiptsCard dealId={dealId} onChanged={() => refreshDealData({ includeReviews: false })} />
      )}

      {/* Shipment tracking: opens at DepositPaid; one timeline whatever the source */}
      {poConfirmed && !['Cancelled', 'Legacy'].includes(deal.status) && (
        <div id="shipment-tracking">
          <ShipmentTrackingCard
            dealId={dealId}
            onChanged={() => refreshDealData({ includeReviews: false })}
            onConfirmReceipt={() => setShowDelivered(true)}
          />
        </div>
      )}

      {/* Commercial Terms */}
      {terms && (
        <Card>
          <CardHeader
            title={t('dealDetail.agreedCommercialTerms')}
            subtitle={t('dealDetail.theCommercialTermsRecorded')}
          />

          <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-sm">
            <div>
              <p className="text-[#64748B] text-xs mb-1">
                {t('dealDetail.totalAmount')}
              </p>
              <p className="font-bold text-[#06245B] text-lg">
                {formatCurrency(terms.totalAmount)}
              </p>
            </div>

            <div>
              <p className="text-[#64748B] text-xs mb-1">
                {t('dealDetail.currency')}
              </p>
              <p className="font-medium text-[#1E293B]">
                {terms.currency || '—'}
              </p>
            </div>

            <div>
              <p className="text-[#64748B] text-xs mb-1">
                {t('offerRevisions.leadTime')}
              </p>
              <p className="font-medium text-[#1E293B]">
                {terms.deliveryLeadTimeDays ?? '—'} {t('myOffers.days')}
              </p>
            </div>

            <div>
              <p className="text-[#64748B] text-xs mb-1">
                {t('offerRevisions.shipping')}
              </p>
              <p className="font-medium text-[#1E293B]">
                {terms.shippingIncluded
                  ? (t('myOffers.included'))
                  : (t('dealDetail.notIncluded'))}
              </p>
            </div>

            <div>
              <p className="text-[#64748B] text-xs mb-1">
                {t('dealDetail.paymentTerms')}
              </p>
              {paymentPlanText(terms, t, language) ? (
                <>
                  <p className="font-medium text-[#1E293B]" data-testid="deal-payment-plan">{paymentPlanText(terms, t, language)}</p>
                  {terms.paymentTerms && <p className="text-xs text-[#64748B] mt-1">{paymentTermsText(terms.paymentTerms, isAr ? 'ar' : 'en')}</p>}
                </>
              ) : (
                <p className="font-medium text-[#1E293B]">{paymentTermsText(terms.paymentTerms, isAr ? 'ar' : 'en') || '—'}</p>
              )}
            </div>

            <div>
              <p className="text-[#64748B] text-xs mb-1">
                {t('dealDetail.offerValidity')}
              </p>
              <p className="font-medium text-[#1E293B]">
                {terms.validityDateUtc
                  ? formatDate(terms.validityDateUtc)
                  : '—'}
              </p>
            </div>
          </div>

          <CardDivider />

          <h4 className="text-sm font-semibold text-[#06245B] mb-3">
            {t('dealDetail.dealLineItems')}
          </h4>

          {lineItems.length === 0 ? (
            <p className="text-sm text-slate-500 py-4 text-center">
              {t('dealDetail.noLineItemsAvailable')}
            </p>
          ) : (
            <div className="overflow-x-auto -mx-2 px-2">
              <table className="w-full min-w-[600px] text-sm">
                <thead>
                  <tr className="text-[#64748B] text-xs border-b border-slate-200">
                    <th className="text-start pb-3 pe-3">
                      {t('catalog.material')}
                    </th>
                    <th className="text-end pb-3 px-3">
                      {t('rfq.quantity')}
                    </th>
                    <th className="text-end pb-3 px-3">
                      {t('myOffers.unitPrice')}
                    </th>
                    <th className="text-end pb-3 ps-3">
                      {t('po.card.total')}
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {lineItems.map((item, index) => (
                    <tr key={item.id || index} className="text-[#1E293B]">
                      <td className="py-3 pe-3 font-medium">
                        {item.materialName || item.productName || '—'}
                      </td>
                      <td className="py-3 px-3 text-end text-slate-600">
                        {item.offeredQuantity ?? item.quantity ?? '—'}
                      </td>
                      <td className="py-3 px-3 text-end">
                        {item.unitPrice != null
                          ? formatCurrency(item.unitPrice)
                          : '—'}
                      </td>
                      <td className="py-3 ps-3 text-end font-semibold">
                        {item.totalPrice != null
                          ? formatCurrency(item.totalPrice)
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Shipments */}
      <Card>
        <div className="flex items-start justify-between gap-3">
          <CardHeader
            title={t('nav.shipments')}
            subtitle={t('dealDetail.shipmentsAssociatedWithThis')}
          />

          <button
            type="button"
            onClick={() => refetchShipments()}
            disabled={shipmentsLoading}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-50"
            aria-label={t('dealDetail.refreshShipments')}
          >
            <RefreshCw size={16} className={shipmentsLoading ? 'animate-spin' : ''} />
          </button>
        </div>

        {shipmentsLoading ? (
          <p className="text-sm text-slate-500 text-center py-6">
            {t('dealDetail.loadingShipments')}
          </p>
        ) : shipmentsError ? (
          <div className="text-center py-6">
            <p className="text-sm text-red-600 mb-3">
              {t('dealDetail.couldNotLoadShipments')}
            </p>
            <Button variant="outline" size="sm" onClick={() => refetchShipments()}>
              {t('myOffers.retry')}
            </Button>
          </div>
        ) : shipments.length === 0 ? (
          <div className="text-center py-8">
            <Truck size={40} className="mx-auto text-[#CBD5E1] mb-3" />
            <p className="text-sm text-[#64748B]">
              {t('dealDetail.noShipmentsRecordedFor')}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {shipments.map((shipment) => (
              <Link
                key={shipment.id}
                to="#shipment-tracking"
                className="flex items-center justify-between gap-3 p-3 bg-[#F4F7FB] rounded-xl hover:bg-[#EAF4FF] transition-colors"
              >
                <div className="min-w-0">
                  <span className="font-medium text-sm text-[#06245B]">
                    {shipment.shipmentNumber || (t('dealDetail.shipment'))}
                  </span>
                  <p className="text-xs text-[#64748B] mt-1">
                    {enumLabel('arrangement', shipment.arrangement, isAr ? 'ar' : 'en')}
                  </p>
                </div>

                <Badge variant="info">
                  {shipment.status || '—'}
                </Badge>
              </Link>
            ))}
          </div>
        )}
      </Card>

      {/* Disputes */}
      {disputes.length > 0 && (
        <Card>
          <CardHeader title={t('dispute.title')} />

          <div className="space-y-3">
            {disputes.map((dispute) => (
              <DisputeCard key={dispute.id} dealId={deal.id} dispute={dispute} />
            ))}
          </div>
        </Card>
      )}

      {/* Reviews */}
      {deal.status === 'Completed' && (
        <Card>
          <CardHeader title={t('dealDetail.reviews')} />

          {reviewsLoading ? (
            <p className="text-sm text-slate-500 text-center py-6">
              {t('dealDetail.loadingReviews')}
            </p>
          ) : reviewsError ? (
            <p className="text-sm text-red-600 text-center py-6">
              {t('dealDetail.couldNotLoadReviews')}
            </p>
          ) : reviews.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-6">
              {t('dealDetail.noReviewsSubmittedYet')}
            </p>
          ) : (
            <div className="space-y-3">
              {reviews.map((review) => (
                <div key={review.id} className="p-4 bg-[#F4F7FB] rounded-xl">
                  <div className="flex items-center gap-2 mb-2 flex-wrap">
                    <div
                      className="flex"
                      role="img"
                      aria-label={`${review.rating} ${t('dealDetail.outOf5Stars')}`}
                    >
                      {Array.from({ length: 5 }).map((_, index) => (
                        <Star
                          key={index}
                          size={16}
                          aria-hidden="true"
                          className={
                            index < review.rating
                              ? 'text-[#F59E0B] fill-[#F59E0B]'
                              : 'text-[#CBD5E1]'
                          }
                        />
                      ))}
                    </div>

                    <span className="text-sm font-medium text-[#06245B]">
                      {review.reviewerCompanyName || '—'}
                    </span>
                  </div>

                  {review.comment && (
                    <p className="text-sm text-[#475569] whitespace-pre-wrap break-words">
                      {review.comment}
                    </p>
                  )}

                  <p className="text-xs text-[#94A3B8] mt-2">
                    {review.createdAtUtc
                      ? formatDate(review.createdAtUtc)
                      : '—'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Cancel Modal */}
      <Modal
        isOpen={showCancel}
        onClose={() => !cancelMutation.isPending && setShowCancel(false)}
        title={t('dealDetail.cancelDeal')}
      >
        <div className="space-y-4 mb-6">
          <p className="text-sm text-[#475569]">
            {t('dealDetail.pleaseExplainWhyYou')}
          </p>

          <textarea
            value={cancelReason}
            onChange={(event) => setCancelReason(event.target.value)}
            placeholder={t('dealDetail.cancellationReason')}
            rows={4}
            maxLength={1000}
            disabled={cancelMutation.isPending}
            className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-[#1266D6] resize-y text-[#1E293B] disabled:bg-slate-50"
          />

          <p className="text-xs text-slate-400 text-end">
            {cancelReason.length}/1000
          </p>
        </div>

        <div className="flex justify-end gap-3">
          <Button
            variant="outline"
            onClick={() => setShowCancel(false)}
            disabled={cancelMutation.isPending}
          >
            {t('dealDetail.goBack')}
          </Button>

          <Button
            variant="danger"
            onClick={() => cancelMutation.mutate()}
            loading={cancelMutation.isPending}
            disabled={!canSubmitCancel || cancelMutation.isPending}
          >
            {t('dealDetail.confirmCancellation')}
          </Button>
        </div>
      </Modal>

      {/* Complete Modal */}
      <Modal
        isOpen={showComplete}
        onClose={() => !completeMutation.isPending && setShowComplete(false)}
        title={t('dealDetail.completeDeal')}
      >
        <div className="space-y-4 mb-6">
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-100">
            <div className="flex items-start gap-2">
              <AlertTriangle size={19} className="text-amber-600 shrink-0 mt-0.5" />
              <p className="text-sm text-amber-800">
                {t('dealDetail.makeSureTheGoods')}
              </p>
            </div>
          </div>

          <p className="text-sm text-[#475569]">
            {t('dealDetail.afterCompletionTheDeal')}
          </p>
        </div>

        <div className="flex justify-end gap-3">
          <Button
            variant="outline"
            onClick={() => setShowComplete(false)}
            disabled={completeMutation.isPending}
          >
            {t('dealDetail.goBack')}
          </Button>

          <Button
            variant="primary"
            icon={<CheckCircle size={16} />}
            onClick={() => completeMutation.mutate()}
            loading={completeMutation.isPending}
            disabled={!canComplete || completeMutation.isPending}
          >
            {t('dealDetail.confirmCompletion')}
          </Button>
        </div>
      </Modal>

      {/* Delivered Modal (buyer) */}
      <Modal
        isOpen={showDelivered}
        onClose={() => !deliveredMutation.isPending && setShowDelivered(false)}
        title={t('order.action.markDelivered')}
      >
        <p className="text-sm text-[#475569] mb-6">{t('order.action.markDeliveredConfirm')}</p>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={() => setShowDelivered(false)} disabled={deliveredMutation.isPending}>
            {t('common.back')}
          </Button>
          <Button
            variant="primary"
            icon={<CheckCircle size={16} />}
            onClick={() => deliveredMutation.mutate()}
            loading={deliveredMutation.isPending}
            disabled={!canMarkDelivered || deliveredMutation.isPending}
          >
            {t('common.confirm')}
          </Button>
        </div>
      </Modal>

      {/* Dispute Modal */}
      <Modal
        isOpen={showDispute}
        onClose={() => !disputeMutation.isPending && setShowDispute(false)}
        title={t('dealDetail.openDispute')}
      >
        <div className="space-y-4 mb-6">
          <div>
            <label className="block text-sm font-medium text-[#475569] mb-2">
              {t('dealDetail.disputeCategory')}
            </label>

            <select
              value={disputeCategory}
              onChange={(event) => setDisputeCategory(Number(event.target.value))}
              disabled={disputeMutation.isPending}
              className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-[#1266D6] bg-white text-[#1E293B]"
            >
              {disputeCategories.map((category) => (
                <option key={category.value} value={category.value}>
                  {t(category.labelKey)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-[#475569] mb-2">
              {t('dealDetail.description')}
            </label>

            <textarea
              value={disputeDescription}
              onChange={(event) => setDisputeDescription(event.target.value)}
              placeholder={t('dealDetail.describeTheIssueAnd')}
              rows={5}
              maxLength={3000}
              disabled={disputeMutation.isPending}
              className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-[#1266D6] resize-y text-[#1E293B] disabled:bg-slate-50"
            />

            <p className="text-xs text-slate-400 text-end mt-1">
              {disputeDescription.length}/3000
            </p>
          </div>
        </div>

        <div className="flex justify-end gap-3">
          <Button
            variant="outline"
            onClick={() => setShowDispute(false)}
            disabled={disputeMutation.isPending}
          >
            {t('common.cancel')}
          </Button>

          <Button
            variant="danger"
            onClick={() => disputeMutation.mutate()}
            loading={disputeMutation.isPending}
            disabled={!canSubmitDispute || disputeMutation.isPending}
          >
            {t('dealDetail.submitDispute')}
          </Button>
        </div>
      </Modal>

      {/* Review Modal */}
      <Modal
        isOpen={showReview}
        onClose={() => !reviewMutation.isPending && setShowReview(false)}
        title={t('dealDetail.rateTheOtherParty')}
      >
        <div className="space-y-5 mb-6">
          <div>
            <label className="block text-sm font-medium text-[#475569] mb-3">
              {t('dealDetail.yourRating')}
            </label>

            <div className="flex gap-2" dir="ltr">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setReviewRating(star)}
                  disabled={reviewMutation.isPending}
                  aria-label={`${star} ${t('dealDetail.stars')}`}
                  aria-pressed={reviewRating === star}
                  className="p-1 rounded-lg hover:bg-amber-50 focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:opacity-50"
                >
                  <Star
                    size={30}
                    className={
                      star <= reviewRating
                        ? 'text-[#F59E0B] fill-[#F59E0B]'
                        : 'text-[#CBD5E1]'
                    }
                  />
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-[#475569] mb-2">
              {t('dealDetail.commentOptional')}
            </label>

            <textarea
              value={reviewComment}
              onChange={(event) => setReviewComment(event.target.value)}
              placeholder={t('dealDetail.shareYourExperienceWith')}
              rows={4}
              maxLength={1000}
              disabled={reviewMutation.isPending}
              className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-[#1266D6] resize-y text-[#1E293B] disabled:bg-slate-50"
            />

            <p className="text-xs text-slate-400 text-end mt-1">
              {reviewComment.length}/1000
            </p>
          </div>
        </div>

        <div className="flex justify-end gap-3">
          <Button
            variant="outline"
            onClick={() => setShowReview(false)}
            disabled={reviewMutation.isPending}
          >
            {t('common.cancel')}
          </Button>

          <Button
            variant="primary"
            onClick={() => reviewMutation.mutate()}
            loading={reviewMutation.isPending}
            disabled={reviewMutation.isPending}
          >
            {t('dealDetail.submitReview')}
          </Button>
        </div>
      </Modal>
    </div>
  )
}
