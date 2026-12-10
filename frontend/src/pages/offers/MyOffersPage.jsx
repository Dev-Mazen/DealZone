import { useState, useEffect, useMemo } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Package,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  History,
  Edit3,
  CheckCircle,
  XCircle,
  AlertCircle,
  Building2,
  Calendar,
  Clock,
  Truck,
  FileText,
  DollarSign,
  TrendingDown,
  Inbox,
  Send,
  Eye,
} from 'lucide-react'
import { offerService } from '../../shared/api/services/offerService'
import { useTranslation } from '../../hooks/useTranslation'
import { usePermissions } from '../../hooks/usePermissions'
import { useRequireVerified } from '../../hooks/useRequireVerified'
import { useToast } from '../../hooks/useToast'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import { PageSpinner } from '../../components/ui/Spinner'
import EmptyState from '../../components/ui/EmptyState'
import { formatCurrency, formatDate } from '../../utils/format'
import { statusMeta } from '../../utils/statusLabels'
import { useFormat } from '../../hooks/useFormat'

const statusOptions = [
  { value: '', labelKey: 'rfqs.allStatuses' },
  { value: 'Submitted', labelKey: 'myOffers.submitted' },
  { value: 'UnderReview', labelKey: 'company.verification.underReview' },
  { value: 'Accepted', labelKey: 'offer.status.accepted' },
  { value: 'Rejected', labelKey: 'offer.status.rejected' },
  { value: 'Superseded', labelKey: 'myOffers.superseded' },
  { value: 'Withdrawn', labelKey: 'myOffers.withdrawn' },
  { value: 'Expired', labelKey: 'offer.status.expired' },
]

export default function MyOffersPage() {
  const fmt = useFormat()
  const { language, t: tx } = useTranslation()
  const isAr = language === 'ar'
  const navigate = useNavigate()
  const toast = useToast()
  const queryClient = useQueryClient()
  const {
    canManageRfqs,
    canSubmitOffers,
    isBuyer,
    isSupplier,
    isBuyerOnly,
    isSupplierOnly,
    hasBothCapabilities,
    isVerified,
    hasCompany,
    isAuthLoading,
  } = usePermissions()

  // Default tab based on role
  const [activeTab, setActiveTab] = useState(
    isSupplierOnly ? 'submitted' : 'received'
  )

  // Sync tab with role once permissions are rehydrated
  useEffect(() => {
    if (isSupplierOnly && activeTab !== 'submitted') {
      setActiveTab('submitted')
    } else if (isBuyerOnly && activeTab !== 'received') {
      setActiveTab('received')
    }
  }, [isSupplierOnly, isBuyerOnly])

  const [statusFilter, setStatusFilter] = useState('')
  const [pageNumber, setPageNumber] = useState(1)
  const pageSize = 10

  // Modal for Viewing Full Offer Details
  const [selectedOfferId, setSelectedOfferId] = useState(null)
  const [rejectReason, setRejectReason] = useState('')
  const [showRejectInput, setShowRejectInput] = useState(false)
  const [withdrawReason, setWithdrawReason] = useState('')
  const [showWithdrawConfirm, setShowWithdrawConfirm] = useState(false)

  // Query: Submitted offers (for supplier)
  const {
    data: apiSubmittedData,
    isLoading: loadingSubmitted,
    error: errorSubmitted,
    refetch: refetchSubmitted,
  } = useQuery({
    queryKey: ['offers', 'mine', { status: statusFilter, pageNumber, pageSize }],
    queryFn: () => offerService.getMine({ status: statusFilter || undefined, pageNumber, pageSize }),
    enabled: activeTab === 'submitted' && isVerified,
    staleTime: 60_000,
  })

  // Query: Received offers (for buyer)
  const {
    data: apiReceivedData,
    isLoading: loadingReceived,
    error: errorReceived,
    refetch: refetchReceived,
  } = useQuery({
    queryKey: ['offers', 'received', { status: statusFilter, pageNumber, pageSize }],
    queryFn: () => offerService.getReceived({ status: statusFilter || undefined, pageNumber, pageSize }),
    enabled: activeTab === 'received' && isVerified,
    staleTime: 60_000,
  })

  // Selected Offer Detail Query
  const { data: apiOfferDetail, isLoading: loadingDetail } = useQuery({
    queryKey: ['offers', selectedOfferId],
    queryFn: () => offerService.get(selectedOfferId),
    enabled: !!selectedOfferId,
  })

  const currentQuery = activeTab === 'submitted'
    ? { data: apiSubmittedData, isLoading: loadingSubmitted, error: errorSubmitted, refetch: refetchSubmitted }
    : { data: apiReceivedData, isLoading: loadingReceived, error: errorReceived, refetch: refetchReceived }

  const offerList = currentQuery.data?.items ?? []
  const totalPages = currentQuery.data?.totalPages ?? 1
  const offerDetail = apiOfferDetail || null

  // Accept Mutation (Buyer accepting quote -> creates Deal)
  const acceptMutation = useMutation({
    mutationFn: () => offerService.accept(selectedOfferId, 'Accepted via DealZone Commercial Portal'),
    onSuccess: (deal) => {
      toast.success(
        tx('offer.selected.toast')
      )
      queryClient.invalidateQueries({ queryKey: ['offers'] })
      queryClient.invalidateQueries({ queryKey: ['deals'] })
      setSelectedOfferId(null)
      if (deal?.id) {
        navigate(`/deals/${deal.id}`)
      } else {
        navigate('/deals')
      }
    },
    onError: (err) => {
      toast.error(err?.problem?.detail || err?.message || (tx('myOffers.failedToAcceptOffer')))
    },
  })

  // Reject Mutation (Buyer rejecting quote)
  const rejectMutation = useMutation({
    mutationFn: () => offerService.reject(selectedOfferId, rejectReason || 'Commercial terms not accepted'),
    onSuccess: () => {
      toast.success(tx('myOffers.offerRejected'))
      queryClient.invalidateQueries({ queryKey: ['offers'] })
      setSelectedOfferId(null)
      setShowRejectInput(false)
      setRejectReason('')
    },
    onError: (err) => {
      toast.error(err?.problem?.detail || err?.message || (tx('myOffers.failedToRejectOffer')))
    },
  })

  // Withdraw Mutation (Supplier withdrawing quote)
  const withdrawMutation = useMutation({
    mutationFn: () => offerService.withdraw(selectedOfferId, withdrawReason),
    onSuccess: () => {
      toast.success(tx('myOffers.offerWithdrawnSuccessfully'))
      queryClient.invalidateQueries({ queryKey: ['offers'] })
      setSelectedOfferId(null)
      setShowWithdrawConfirm(false)
      setWithdrawReason('')
    },
    onError: (err) => {
      toast.error(err?.problem?.detail || err?.message || (tx('myOffers.failedToWithdrawOffer')))
    },
  })

  // No company yet. An unverified company browses this page normally (banner + empty state).
  if (!isAuthLoading && !hasCompany) {
    return (
      <div className="max-w-2xl mx-auto py-12 text-center">
        <div className="w-16 h-16 bg-amber-50 text-amber-600 rounded-3xl flex items-center justify-center mx-auto mb-4 border border-amber-200">
          <AlertCircle size={32} />
        </div>
        <h2 className="text-xl font-bold text-[#06245B] mb-2">
          {tx('myOffers.companyVerificationRequired')}
        </h2>
        <p className="text-sm text-[#64748B] mb-6 leading-relaxed">
          {tx('verification.gateBody')}
        </p>
        <Button as={Link} to="/onboarding/verification" variant="primary" size="md">
          {tx('rfqs.completeVerification')}
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* ============================================================
          HEADER WITH TAB TOGGLE & FILTERS
          ============================================================ */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#06245B] tracking-tight">
              {activeTab === 'received'
                ? tx('myOffers.incomingSupplierQuotationsOffers'): tx('myOffers.mySubmittedQuotesOffers')}
            </h1>
            <p className="text-sm text-slate-500 mt-1 max-w-xl">
              {activeTab === 'received'
                ? isAr
                  ? tx('offers.received.subtitle')
                  : 'Compare supplier quotes, lead times, and payment terms to accept and close deals.'
                : tx('myOffers.monitorYourSubmittedOffers')}
            </p>
          </div>

          {/* Tab Toggle: Buyer (Received) vs Supplier (Submitted) */}
          {(canManageRfqs || canSubmitOffers || hasBothCapabilities) && (
            <div className="inline-flex rounded-2xl bg-slate-100 p-1.5 text-xs font-bold shrink-0 border border-slate-200">
              {(canManageRfqs || hasBothCapabilities) && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('received')
                    setPageNumber(1)
                  }}
                  className={`px-4 py-2 rounded-xl transition-all flex items-center gap-1.5 ${
                    activeTab === 'received'
                      ? 'bg-white text-[#06245B] shadow-xs font-extrabold'
                      : 'text-slate-600 hover:text-[#06245B]'
                  }`}
                >
                  <Inbox size={15} />
                  <span>{tx('myOffers.receivedBuyer')}</span>
                </button>
              )}

              {(canSubmitOffers || hasBothCapabilities) && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('submitted')
                    setPageNumber(1)
                  }}
                  className={`px-4 py-2 rounded-xl transition-all flex items-center gap-1.5 ${
                    activeTab === 'submitted'
                      ? 'bg-white text-[#06245B] shadow-xs font-extrabold'
                      : 'text-slate-600 hover:text-[#06245B]'
                  }`}
                >
                  <Send size={15} />
                  <span>{tx('myOffers.submittedSupplier')}</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Filter Bar */}
        <div className="mt-6 pt-6 border-t border-slate-100 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <span className="text-xs font-bold text-slate-500">
              {tx('myOffers.filterByStatus')}
            </span>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value)
                setPageNumber(1)
              }}
              className="px-3.5 py-1.5 rounded-2xl border border-slate-200 text-xs font-semibold focus:outline-none focus:border-[#1266D6] bg-white text-slate-800"
            >
              {statusOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {tx(opt.labelKey)}
                </option>
              ))}
            </select>
          </div>

          <span className="text-xs text-slate-400 font-mono">
            {currentQuery.isLoading ? '...' : `${offerList.length} ${tx('myOffers.offersListed')}`}
          </span>
        </div>
      </div>

      {/* ============================================================
          OFFERS CARDS GRID
          ============================================================ */}
      {currentQuery.isLoading && <PageSpinner />}

      {!currentQuery.isLoading && currentQuery.error && (
        <div className="bg-rose-50 border border-rose-200 rounded-3xl p-6 text-center">
          <p className="text-sm font-bold text-rose-800 mb-2">
            {tx('myOffers.failedToLoadOffers')}
          </p>
          <p className="text-xs text-rose-600 mb-4">
            {currentQuery.error?.problem?.detail || currentQuery.error?.message}
          </p>
          <Button size="sm" variant="outline" onClick={() => currentQuery.refetch()}>
            {tx('myOffers.retry')}
          </Button>
        </div>
      )}

      {!currentQuery.isLoading && !currentQuery.error && offerList.length === 0 && (
        <div className="bg-white rounded-3xl p-12 border border-slate-200/80 text-center">
          <EmptyState
            icon={Package}
            title={
              !isVerified
                ? tx('unverifiedBrowse.empty.offers.title')
                : activeTab === 'submitted'
                ? tx('myOffers.noSubmittedOffersYet'): tx('myOffers.noIncomingQuotesYet')}
            description={
              !isVerified
                ? tx('unverifiedBrowse.empty.offers.body')
                : activeTab === 'submitted'
                ? tx('myOffers.exploreOpenMarketRfqs'): tx('myOffers.whenYouPublishRfqs')}
            action={
              <Button as={Link} to="/rfqs" variant="primary">
                {activeTab === 'submitted'
                  ? tx('myOffers.exploreOpenRfqs'): tx('myOffers.manageYourRfqs')}
              </Button>
            }
          />
        </div>
      )}

      {!currentQuery.isLoading && !currentQuery.error && offerList.length > 0 && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {offerList.map((offer) => (
              <div
                key={offer.id}
                onClick={() => setSelectedOfferId(offer.id)}
                className="bg-white rounded-3xl border border-slate-200/80 p-5 sm:p-6 cursor-pointer hover:border-[#1266D6] hover:shadow-md transition-all duration-200 flex flex-col justify-between group"
              >
                <div>
                  {/* Header: Offer ID & Status */}
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div>
                      <span className="text-xs font-mono text-slate-400 block mb-0.5">
                        {offer.offerNumber}
                      </span>
                      <h3 className="font-bold text-[#06245B] text-base leading-snug group-hover:text-[#1266D6] transition-colors">
                        {offer.rfqTitle || offer.rfqNumber}
                      </h3>
                      <p className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
                        <Building2 size={13} className="text-[#1266D6]" />
                        <Link
                          to={`/suppliers/${offer.supplierCompanyId}`}
                          onClick={(e) => e.stopPropagation()}
                          className="hover:text-[#1266D6] hover:underline"
                        >
                          {offer.supplierCompanyName || tx('myOffers.supplierFallback')}
                        </Link>
                      </p>
                    </div>

                    <div className="flex flex-col items-end gap-1.5">
                      <Badge variant={statusMeta('offer', offer.status, isAr).variant}>
                        {statusMeta('offer', offer.status, isAr).label}
                      </Badge>
                      {offer.revisionNumber > 1 && (
                        <span className="text-[10px] font-extrabold bg-blue-50 text-[#1266D6] px-2 py-0.5 rounded-full border border-blue-100">
                          {tx('offer.revisionShort')} {offer.revisionNumber}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Financial and Logistics Specs */}
                  <div className="grid grid-cols-3 gap-2 py-3 my-3 border-y border-slate-100 text-xs">
                    <div>
                      <span className="text-slate-400 block mb-0.5">
                        {tx('myOffers.totalValue')}
                      </span>
                      <span className="font-extrabold text-[#06245B] text-sm">
                        {fmt.currency(offer.totalAmount, offer.currency)}
                      </span>
                    </div>

                    <div>
                      <span className="text-slate-400 block mb-0.5">
                        {tx('myOffers.leadTime')}
                      </span>
                      <span className="font-bold text-slate-700">
                        {offer.deliveryLeadTimeDays} {tx('myOffers.days')}
                      </span>
                    </div>

                    <div>
                      <span className="text-slate-400 block mb-0.5">
                        {tx('myOffers.validUntil2')}
                      </span>
                      <span className="font-bold text-slate-700">
                        {formatDate(offer.validityDateUtc)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Card Footer: Action Buttons */}
                <div
                  className="mt-2 pt-3 flex items-center justify-between text-xs"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className="text-slate-400">
                    {formatDate(offer.submittedAtUtc)}
                  </span>

                  <div className="flex items-center gap-2">
                    <Link
                      to={`/rfqs/${offer.rfqId}`}
                      className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500 hover:text-[#06245B] transition-colors"
                      title={tx('myOffers.viewRfqDetails')}
                    >
                      <ExternalLink size={15} />
                    </Link>

                    {/* Supplier Revise Action */}
                    {activeTab === 'submitted' &&
                      (offer.status === 'Submitted' || offer.status === 'UnderReview') && (
                        <Link
                          to={`/offers/${offer.id}/revise`}
                          className="px-2.5 py-1.5 rounded-xl bg-blue-50 text-[#1266D6] hover:bg-blue-100 font-bold transition-colors flex items-center gap-1"
                          title={tx('myOffers.reviseOffer2')}
                        >
                          <Edit3 size={13} />
                          <span>{tx('myOffers.revise')}</span>
                        </Link>
                      )}

                    {/* Supplier Quick Withdraw Action */}
                    {activeTab === 'submitted' &&
                      (offer.status === 'Submitted' || offer.status === 'UnderReview') && (
                        <Button
                          size="xs"
                          variant="ghost"
                          className="!text-amber-700 hover:!bg-amber-50"
                          onClick={() => {
                            setSelectedOfferId(offer.id)
                            setShowWithdrawConfirm(true)
                          }}
                        >
                          {tx('myOffers.withdraw')}
                        </Button>
                      )}

                    {/* Buyer Accept / Evaluate Action */}
                    {activeTab === 'received' &&
                      (offer.status === 'Submitted' || offer.status === 'UnderReview') && (
                        <Button
                          size="xs"
                          variant="primary"
                          onClick={() => setSelectedOfferId(offer.id)}
                        >
                          {tx('myOffers.evaluateAccept')}
                        </Button>
                      )}

                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => setSelectedOfferId(offer.id)}
                    >
                      {tx('myOffers.details')}
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-6">
              <Button
                variant="outline"
                size="sm"
                icon={<ChevronLeft size={16} />}
                disabled={pageNumber <= 1}
                onClick={() => setPageNumber((p) => p - 1)}
              >
                {tx('common.previous')}
              </Button>
              <span className="text-xs text-slate-500 font-mono">
                {tx('myOffers.pagenumberTotalpages', { pageNumber, totalPages })}
              </span>
              <Button
                variant="outline"
                size="sm"
                iconEnd={<ChevronRight size={16} />}
                disabled={pageNumber >= totalPages}
                onClick={() => setPageNumber((p) => p + 1)}
              >
                {tx('common.next')}
              </Button>
            </div>
          )}
        </div>
      )}

      {/* ============================================================
          OFFER DETAIL & COMMERCIAL EVALUATION MODAL
          ============================================================ */}
      <Modal
        isOpen={!!selectedOfferId}
        onClose={() => {
          setSelectedOfferId(null)
          setShowRejectInput(false)
          setShowWithdrawConfirm(false)
          setWithdrawReason('')
        }}
        title={
          offerDetail
            ? `${offerDetail.offerNumber} · ${offerDetail.supplierCompanyName}`
            : tx('myOffers.commercialOfferDetails')}
        size="lg"
      >
        {offerDetail && (
          <div className="space-y-5">
            {/* Snapshot */}
            <div className="bg-slate-50 p-4 rounded-3xl border border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <span className="text-slate-400 block mb-0.5">{tx('myOffers.totalPrice')}</span>
                <span className="font-extrabold text-[#06245B] text-base">
                  {fmt.currency(offerDetail.totalAmount, offerDetail.currency)}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block mb-0.5">{tx('myOffers.leadTime')}</span>
                <span className="font-bold text-slate-800">
                  {offerDetail.deliveryLeadTimeDays} {tx('myOffers.days')}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block mb-0.5">{tx('myOffers.shipping')}</span>
                <span className="font-bold text-slate-800">
                  {offerDetail.shippingIncluded ? (tx('myOffers.included')) : (tx('myOffers.excluded'))}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block mb-0.5">{tx('myOffers.validUntil')}</span>
                <span className="font-bold text-slate-800">
                  {formatDate(offerDetail.validityDateUtc)}
                </span>
              </div>
            </div>

            {/* Line items quoted */}
            <div>
              <h4 className="font-bold text-[#06245B] text-sm mb-2">
                {tx('myOffers.quotedMaterialItems')}
              </h4>
              <div className="border border-slate-200 rounded-2xl overflow-hidden">
                <table className="w-full text-xs text-start">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <tr>
                      <th className="py-2.5 px-3">{tx('catalog.material')}</th>
                      <th className="py-2.5 px-3 text-end">{tx('quote.compare.qty')}</th>
                      <th className="py-2.5 px-3 text-end">{tx('myOffers.unitPrice')}</th>
                      <th className="py-2.5 px-3 text-end">{tx('po.card.total')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {offerDetail.items?.map((item, idx) => (
                      <tr key={item.id || idx} className="hover:bg-slate-50/50">
                        <td className="py-2.5 px-3">
                          <span className="font-bold text-[#06245B] block">{item.materialName}</span>
                          {item.materialSpecifications && (
                            <span className="text-slate-400 text-[11px] block">{item.materialSpecifications}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-end font-mono">{item.offeredQuantity}</td>
                        <td className="py-2.5 px-3 text-end font-mono">{formatCurrency(item.unitPrice)}</td>
                        <td className="py-2.5 px-3 text-end font-mono font-bold text-[#06245B]">
                          {formatCurrency(item.totalPrice)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Terms and Notes */}
            {(offerDetail.paymentTerms || offerDetail.notes) && (
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 text-xs space-y-1.5">
                {offerDetail.paymentTerms && (
                  <p>
                    <strong className="text-slate-700">{tx('myOffers.paymentTerms')}</strong>
                    <span className="text-slate-600">{offerDetail.paymentTerms}</span>
                  </p>
                )}
                {offerDetail.notes && (
                  <p>
                    <strong className="text-slate-700">{tx('myOffers.notes')}</strong>
                    <span className="text-slate-600">{offerDetail.notes}</span>
                  </p>
                )}
              </div>
            )}

            {/* Reject Reason input */}
            {showRejectInput && (
              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 space-y-2">
                <label className="block text-xs font-bold text-rose-800">
                  {tx('myOffers.reasonForRejection')}
                </label>
                <input
                  type="text"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder={tx('myOffers.stateReasonForRejection')}
                  className="w-full px-3 py-1.5 rounded-xl border border-rose-300 text-xs focus:outline-none bg-white text-slate-800"
                />
              </div>
            )}

            {/* Withdraw Confirmation input */}
            {showWithdrawConfirm && (
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 space-y-2">
                <div className="flex items-center gap-2 text-amber-800 text-xs font-bold">
                  <AlertCircle size={15} />
                  <span>
                    {tx('myOffers.areYouSureYou')}
                  </span>
                </div>
                <input
                  type="text"
                  value={withdrawReason}
                  onChange={(e) => setWithdrawReason(e.target.value)}
                  placeholder={tx('myOffers.reasonForWithdrawalOptional')}
                  className="w-full px-3 py-1.5 rounded-xl border border-amber-300 text-xs focus:outline-none bg-white text-slate-800"
                />
              </div>
            )}

            {/* Modal Actions */}
            <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <Link
                to={`/rfqs/${offerDetail.rfqId}`}
                className="text-xs font-semibold text-[#1266D6] hover:underline flex items-center gap-1"
              >
                <span>{tx('myOffers.openRfqDetails')}</span>
                <ExternalLink size={13} />
              </Link>

              <div className="flex items-center gap-2">
                {/* Buyer actions */}
                {activeTab === 'received' &&
                  (offerDetail.status === 'Submitted' || offerDetail.status === 'UnderReview') && (
                    <>
                      {!showRejectInput ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="!text-rose-600 hover:!bg-rose-50"
                          onClick={() => setShowRejectInput(true)}
                        >
                          {tx('myOffers.reject')}
                        </Button>
                      ) : (
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => rejectMutation.mutate()}
                          loading={rejectMutation.isPending}
                        >
                          {tx('myOffers.confirmRejection')}
                        </Button>
                      )}

                      <Button
                        variant="primary"
                        size="sm"
                        icon={<CheckCircle size={15} />}
                        onClick={() => acceptMutation.mutate()}
                        loading={acceptMutation.isPending}
                      >
                        {tx('myOffers.acceptCloseDeal')}
                      </Button>
                    </>
                  )}

                {/* Supplier revise & withdraw actions */}
                {activeTab === 'submitted' &&
                  (offerDetail.status === 'Submitted' || offerDetail.status === 'UnderReview') && (
                    <>
                      {!showWithdrawConfirm ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="!text-amber-700 hover:!bg-amber-50"
                          onClick={() => setShowWithdrawConfirm(true)}
                        >
                          {tx('myOffers.withdrawOffer')}
                        </Button>
                      ) : (
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => withdrawMutation.mutate()}
                          loading={withdrawMutation.isPending}
                        >
                          {tx('myOffers.confirmWithdrawal')}
                        </Button>
                      )}

                      <Button
                        as={Link}
                        to={`/offers/${offerDetail.id}/revise`}
                        variant="primary"
                        size="sm"
                        icon={<Edit3 size={15} />}
                      >
                        {tx('myOffers.reviseOffer')}
                      </Button>
                    </>
                  )}

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSelectedOfferId(null)
                    setShowRejectInput(false)
                    setShowWithdrawConfirm(false)
                    setWithdrawReason('')
                  }}
                >
                  {tx('common.close')}
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
