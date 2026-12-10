import { useState, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Plus,
  Search,
  FileText,
  MapPin,
  ChevronLeft,
  ChevronRight,
  TrendingDown,
  Building2,
  Clock,
  Send,
  Eye,
  AlertCircle,
  Copy,
} from 'lucide-react'
import { rfqService } from '../shared/api/services/rfqService'
import { useTranslation } from '../hooks/useTranslation'
import { useGovernorates } from '../hooks/useGovernorates'
import { usePermissions } from '../hooks/usePermissions'
import { useRequireVerified } from '../hooks/useRequireVerified'
import Button from '../components/ui/Button'
import Badge from '../components/ui/Badge'
import EmptyState from '../components/ui/EmptyState'
import { formatDate, formatCurrency } from '../utils/format'
import { statusMeta, rfqStatusOf } from '../utils/statusLabels'
import { ROUTES } from '../constants/routes'

const statusOptions = [
  { value: '', labelKey: 'rfqs.allStatuses' },
  { value: 'Published', labelKey: 'rfqs.publishedOpenForQuotes' },
  { value: 'Draft', labelKey: 'rfq.status.draft' },
  { value: 'Closed', labelKey: 'rfq.status.closed' },
  { value: 'Cancelled', labelKey: 'rfq.status.cancelled' },
]

export default function RfqsPage() {
  const { language, t: tx } = useTranslation()
  const isAr = language === 'ar'
  const { place } = useGovernorates(isAr)
  const navigate = useNavigate()
  const { guard } = useRequireVerified()
  const {
    canManageRfqs,
    couldManageRfqs,
    hasBothCapabilities,
    isSupplierOnly,
    isBuyerOnly,
    isVerified,
    hasCompany,
    isAuthLoading,
  } = usePermissions()

  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [pageNumber, setPageNumber] = useState(1)
  const pageSize = 12

  // View mode: 'mine' (Buyer RFQs) or 'discover' (Market Feed for Supplier)
  const [dualViewMode, setDualViewMode] = useState(isSupplierOnly ? 'discover' : 'mine')

  // Keep dualViewMode in sync with permission rehydration
  useEffect(() => {
    if (isSupplierOnly && dualViewMode !== 'discover') {
      setDualViewMode('discover')
    } else if (isBuyerOnly && dualViewMode !== 'mine') {
      setDualViewMode('mine')
    }
  }, [isSupplierOnly, isBuyerOnly, dualViewMode])

  const isSupplierView = isSupplierOnly || (hasBothCapabilities && dualViewMode === 'discover')

  // Real API Query for RFQs
  const { data: apiData, isLoading: isQueryLoading } = useQuery({
    queryKey: isSupplierView
      ? ['rfqs', 'discovery', { searchTerm, pageNumber, pageSize }]
      : ['rfqs', 'mine', { status: statusFilter, searchTerm, pageNumber, pageSize }],
    queryFn: async () => {
      if (isSupplierView) {
        return rfqService.discover({ searchTerm: searchTerm.trim() || undefined, pageNumber, pageSize })
      } else {
        return rfqService.getMine({ status: statusFilter || undefined, searchTerm: searchTerm.trim() || undefined, pageNumber, pageSize })
      }
    },
    enabled: isVerified,
    staleTime: 30_000,
  })

  // Real items from persisted database
  const rfqList = apiData?.items || []

  // Company verification prompt for unverified users
  // No company yet: nothing to show. An unverified company browses this page normally (banner + empty state).
  if (!isAuthLoading && !hasCompany) {
    return (
      <div className="max-w-2xl mx-auto py-12 text-center">
        <div className="w-16 h-16 bg-amber-50 text-amber-600 rounded-3xl flex items-center justify-center mx-auto mb-4 border border-amber-200">
          <AlertCircle size={32} />
        </div>
        <h2 className="text-xl font-bold text-[#06245B] mb-2">
          {tx('rfqs.companyVerificationRequired')}
        </h2>
        <p className="text-sm text-[#64748B] mb-6 leading-relaxed">
          {tx('verification.gateBody')}
        </p>
        <Button as={Link} to={ROUTES.VERIFICATION} variant="primary" size="md">
          {tx('rfqs.completeVerification')}
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* ============================================================
          HEADER WITH ROLE SWITCHING & PRIMARY ACTIONS
          ============================================================ */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 flex-wrap mb-2">
              <h1 className="text-2xl sm:text-3xl font-extrabold text-[#06245B] tracking-tight">
                {isSupplierView
                  ? tx('rfqs.openRfqs'): tx('rfqs.myRfqs')}
              </h1>

              {/* Dual Capability View Toggle */}
              {hasBothCapabilities && (
                <div className="inline-flex rounded-2xl bg-slate-100 p-1 text-xs font-bold border border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      setDualViewMode('mine')
                      setPageNumber(1)
                    }}
                    className={`px-3 py-1.5 rounded-xl transition-all ${
                      !isSupplierView
                        ? 'bg-white text-[#06245B] shadow-xs font-extrabold'
                        : 'text-slate-600 hover:text-[#06245B]'
                    }`}
                  >
                    {tx('rfqs.buyerMyRfqs')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDualViewMode('discover')
                      setPageNumber(1)
                    }}
                    className={`px-3 py-1.5 rounded-xl transition-all ${
                      isSupplierView
                        ? 'bg-white text-[#06245B] shadow-xs font-extrabold'
                        : 'text-slate-600 hover:text-[#06245B]'
                    }`}
                  >
                    {tx('rfqs.supplierOpenRfqs')}
                  </button>
                </div>
              )}
            </div>

            <p className="text-sm text-slate-500 max-w-2xl">
              {isSupplierView
                ? tx('rfqs.exploreActiveOpenRfqs'): tx('rfqs.publishAnRfqDefine')}
            </p>
          </div>

          {/* Action button: Buyer only */}
          {couldManageRfqs && !isSupplierView && (
            <Button
              as={Link}
              to={ROUTES.RFQ_CREATE}
              onClick={guard()}
              variant="primary"
              size="md"
              icon={<Plus size={18} />}
              className="shrink-0"
            >
              {tx('rfqs.createNewRfq')}
            </Button>
          )}
        </div>

        {/* Filter and Search Bar */}
        <div className="mt-6 pt-6 border-t border-slate-100 flex flex-col sm:flex-row items-center gap-3">
          {/* Search */}
          <div className="relative flex-1 w-full">
            <Search size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="search"
              placeholder={
                tx('rfqs.searchByRfqNumber')}
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value)
                setPageNumber(1)
              }}
              className="w-full ps-9 pe-4 py-2.5 rounded-2xl border border-slate-200 text-sm
                         focus:outline-none focus:border-[#1266D6] focus:ring-2 focus:ring-[#1266D6]/10
                         placeholder:text-slate-400 text-slate-800 bg-white"
            />
          </div>

          {/* Status filter (Buyer view) */}
          {!isSupplierView && (
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value)
                setPageNumber(1)
              }}
              className="px-4 py-2.5 rounded-2xl border border-slate-200 text-xs sm:text-sm font-semibold
                         focus:outline-none focus:border-[#1266D6] bg-white text-slate-800 shrink-0"
            >
              {statusOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {tx(opt.labelKey)}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* ============================================================
          RFQS LISTING
          ============================================================ */}
      {isQueryLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="bg-white rounded-3xl border border-slate-200/80 p-5 flex flex-col justify-between animate-pulse space-y-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div className="space-y-1.5">
                    <div className="h-3 w-20 bg-slate-200 rounded" />
                    <div className="h-5 w-28 bg-blue-100 rounded-full" />
                  </div>
                  <div className="h-5 w-16 bg-slate-200 rounded-full" />
                </div>
                <div className="h-5 w-3/4 bg-slate-200 rounded mb-4" />
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100 space-y-2">
                  <div className="h-3 w-1/2 bg-slate-200 rounded" />
                  <div className="h-3 w-2/3 bg-slate-200 rounded" />
                  <div className="h-3 w-1/2 bg-slate-200 rounded" />
                </div>
              </div>
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                <div className="h-4 w-16 bg-slate-200 rounded" />
                <div className="h-7 w-24 bg-slate-200 rounded-xl" />
              </div>
            </div>
          ))}
        </div>
      ) : rfqList.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 border border-slate-200/80 text-center">
          <EmptyState
            icon={FileText}
            title={
              !isVerified
                ? tx('unverifiedBrowse.empty.rfqs.title')
                : isSupplierView
                ? tx('rfqs.noOpenRfqsFound'): tx('rfqs.noRfqsCreatedYet')}
            description={
              !isVerified
                ? tx('unverifiedBrowse.empty.rfqs.body')
                : isSupplierView
                ? tx('rfqs.tryAdjustingYourSearch'): tx('rfqs.publishYourFirstProcurement')}
            action={
              couldManageRfqs && !isSupplierView ? (
                <Button as={Link} to={ROUTES.RFQ_CREATE} onClick={guard()} variant="primary">
                  {tx('rfqs.createYourFirstRfq')}
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {rfqList.map((rfq) => {
              const catName = isAr
                ? rfq.targetCategoryNameAr || rfq.targetCategoryNameEn
                : rfq.targetCategoryNameEn || rfq.targetCategoryNameAr

              const statusInfo = statusMeta('rfq', rfqStatusOf(rfq), isAr)

              return (
                <div
                  key={rfq.id}
                  onClick={() => navigate(ROUTES.RFQ_DETAIL(rfq.id))}
                  className="bg-white rounded-3xl border border-slate-200/80 p-5 cursor-pointer hover:border-[#1266D6] hover:shadow-md transition-all duration-200 flex flex-col justify-between group"
                >
                  <div>
                    {/* Card Top: RFQ Number & Status Badge */}
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div>
                        <span className="text-xs font-mono text-slate-400 block mb-0.5">
                          {rfq.rfqNumber}
                        </span>
                        <span className="text-[11px] font-bold text-[#1266D6] bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-100">
                          {catName || tx('rfqs.categoryFallback')}
                        </span>
                      </div>

                      <Badge variant={statusInfo.variant}>
                        {statusInfo.label}
                      </Badge>
                    </div>

                    {/* Title */}
                    <h3 className="font-bold text-[#06245B] text-base leading-snug group-hover:text-[#1266D6] transition-colors mb-3 line-clamp-2">
                      {isAr ? rfq.title : rfq.titleEn || rfq.title}
                    </h3>

                    {/* Logistics and Dates */}
                    <div className="space-y-2 text-xs text-slate-500 mb-4 p-3 rounded-2xl bg-slate-50 border border-slate-100">
                      <div className="flex items-center gap-2">
                        <MapPin size={14} className="text-[#1266D6] shrink-0" />
                        <span className="truncate">
                          {place([rfq.deliveryCity, rfq.deliveryGovernorate].filter(Boolean).join(', '))}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <Clock size={14} className="text-amber-600 shrink-0" />
                        <span>
                          {tx('rfqs.closes')}
                          <strong>{formatDate(rfq.closingDateUtc)}</strong>
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <Building2 size={14} className="text-slate-400 shrink-0" />
                        <span className="truncate">
                          {tx('rfqs.buyer')}
                          <strong className="text-slate-700">{rfq.buyerCompanyName}</strong>
                        </span>
                      </div>
                    </div>

                    {/* Quotes Summary Snapshot */}
                    {isSupplierView && rfq.currentLowestUnitPrice ? (
                      <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-between mb-4">
                        <div>
                          <span className="text-[11px] font-semibold text-emerald-800 block flex items-center gap-1">
                            <TrendingDown size={13} />
                            <span>{tx('rfqs.currentLowestBid')}</span>
                          </span>
                          <span className="text-base font-extrabold text-emerald-900">
                            {formatCurrency(rfq.currentLowestUnitPrice)}
                          </span>
                          <span className="text-[11px] text-emerald-700 font-mono ms-1">
                            / {isAr ? rfq.unit : rfq.unitEn || 'ton'}
                          </span>
                        </div>

                        <div className="text-end">
                          <span className="text-[10px] font-bold text-emerald-700 bg-white/80 px-2 py-0.5 rounded-full border border-emerald-200">
                            {rfq.offersCount} {tx('rfqs.bids')}
                          </span>
                        </div>
                      </div>
                    ) : !isSupplierView && (
                      <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between mb-4 text-xs">
                        <span className="text-slate-500">
                          {tx('rfqs.quotesReceived')}
                          <strong className="text-[#06245B] font-bold">{rfq.offersCount ?? 0}</strong>
                        </span>

                        {rfq.lowestBidAmount && (
                          <span className="font-bold text-[#1266D6]">
                            {tx('rfqs.best')}
                            {formatCurrency(rfq.lowestBidAmount)}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Card Bottom CTA */}
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs text-slate-400">
                      {rfq.itemCount} {tx('rfqs.lineItems')}
                    </span>

                    {isSupplierView ? (
                      <Button
                        size="xs"
                        variant="primary"
                        icon={<Send size={13} />}
                        onClick={(e) => {
                          e.stopPropagation()
                          navigate(`/rfqs/${rfq.id}/submit-offer`)
                        }}
                      >
                        {tx('rfqs.submitOffer')}
                      </Button>
                    ) : (
                      <Button
                        size="xs"
                        variant="outline"
                        icon={<Eye size={13} />}
                        onClick={(e) => {
                          e.stopPropagation()
                          navigate(ROUTES.RFQ_DETAIL(rfq.id))
                        }}
                      >
                        {tx('rfqs.manageRfq')}
                      </Button>
                    )}
                    {!isSupplierView && canManageRfqs && (
                      <Button
                        size="xs"
                        variant="ghost"
                        icon={<Copy size={13} />}
                        onClick={(e) => {
                          e.stopPropagation()
                          navigate(`${ROUTES.RFQ_CREATE}?repeat=${rfq.id}`)
                        }}
                      >
                        {tx('wiz.repeat')}
                      </Button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          {/* Pagination */}
          {apiData && apiData.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-100 pt-4">
              <p className="text-xs text-slate-500">
                {tx('rfqs.showingPagePagenumberOf', { pageNumber: apiData.pageNumber, totalPages: apiData.totalPages, totalCount: apiData.totalCount })}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="xs"
                  icon={<ChevronLeft size={14} className={isAr ? 'rotate-180' : ''} />}
                  disabled={apiData.pageNumber <= 1}
                  onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
                >
                  {tx('common.previous')}
                </Button>
                <Button
                  variant="outline"
                  size="xs"
                  icon={<ChevronRight size={14} className={isAr ? 'rotate-180' : ''} />}
                  disabled={apiData.pageNumber >= apiData.totalPages}
                  onClick={() => setPageNumber((p) => p + 1)}
                >
                  {tx('common.next')}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
